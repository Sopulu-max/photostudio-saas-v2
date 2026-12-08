begin;

alter table weave.bookings add column if not exists requester_name text,
  add column if not exists requester_email text;

comment on column weave.bookings.requester_name is
  'Name supplied on a public request. The studio assigns the actual client when accepting.';
comment on column weave.bookings.requester_email is
  'Email supplied on a public request. It does not identify an existing client account.';

update weave.bookings b
set requester_name = coalesce(b.requester_name, person.name),
    requester_email = coalesce(b.requester_email, person.email)
from weave.people person
where b.requested_at is not null and b.client_id = person.id and b.studio_id = person.studio_id
  and b.requester_name is null and b.requester_email is null;

create or replace function weave.submit_studio_booking_form(
  p_token uuid, p_revision timestamptz, p_name text, p_email text,
  p_details text, p_date date, p_answers jsonb
) returns text language plpgsql set search_path = '' as $$
declare
  v_form weave.booking_forms;
  v_booking uuid;
  v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  select * into v_form from weave.booking_forms
    where public_token = p_token and published_at is not null and updated_at = p_revision
    for share;
  if not found then raise exception 'Booking form unavailable or changed'; end if;

  insert into weave.bookings(
    studio_id, requester_name, requester_email, wants, asked_for, turn, requested_at,
    request_token, request_form_id, form_submission
  ) values (
    v_form.studio_id, p_name, p_email, case when v_form.ask_details then p_details end,
    case when v_form.ask_date then p_date end, 'us', now(), v_token, v_form.id,
    jsonb_build_object('title', v_form.title, 'answers', p_answers)
  ) returning id into v_booking;
  insert into weave.events(studio_id, subject_type, subject_id, action, payload)
    values (v_form.studio_id, 'booking', v_booking, 'requested',
      jsonb_build_object('form_id', v_form.id, 'form_title', v_form.title));
  return v_token;
end;
$$;

-- Accepting a request and assigning the client are a single write. A null
-- selection means staff chose to create a client from the submitted contact.
create or replace function weave.accept_booking_request_with_client(
  p_studio_id uuid, p_actor_id uuid, p_booking_id uuid, p_client_id uuid, p_reply text
) returns text language plpgsql set search_path = '' as $$
declare
  v_request weave.bookings;
  v_client_id uuid;
  v_client_name text;
begin
  perform 1 from weave.people
    where id = p_actor_id and studio_id = p_studio_id and joined_at is not null and left_at is null;
  if not found then raise exception 'Sign in to accept a booking request.'; end if;

  select * into v_request from weave.bookings
    where id = p_booking_id and studio_id = p_studio_id and requested_at is not null
    for update;
  if not found then raise exception 'Booking request unavailable.'; end if;
  if v_request.accepted_at is not null or v_request.declined_at is not null then
    raise exception 'That request has already been answered.';
  end if;

  if p_client_id is not null then
    select p.id, p.name into v_client_id, v_client_name from weave.people p
      where p.id = p_client_id and p.studio_id = p_studio_id and p.joined_at is null
        and exists (select 1 from weave.bookings b where b.client_id = p.id
          and b.studio_id = p_studio_id and b.id <> p_booking_id)
      for key share of p;
    if not found then raise exception 'The selected client is unavailable.'; end if;
  else
    -- Older requests already wrote their own contact row at submission.
    select id, name into v_client_id, v_client_name from weave.people
      where id = v_request.client_id and studio_id = p_studio_id and joined_at is null
      for key share;
    if not found then
      if nullif(btrim(v_request.requester_name), '') is null then
        raise exception 'Select an existing client for this request.';
      end if;
      insert into weave.people (studio_id, name, email)
        values (p_studio_id, v_request.requester_name, v_request.requester_email)
        returning id, name into v_client_id, v_client_name;
    end if;
  end if;

  update weave.bookings set client_id = v_client_id, accepted_at = now(), answered_with = p_reply,
      turn = case when v_request.scheduled_for is null then 'us' else 'scheduled' end
    where id = p_booking_id and studio_id = p_studio_id;
  insert into weave.events (studio_id, subject_type, subject_id, action, actor_id, payload)
    values (p_studio_id, 'booking', p_booking_id, 'accepted', p_actor_id, '{}'::jsonb);
  return v_client_name;
end;
$$;

revoke execute on function weave.accept_booking_request_with_client(uuid, uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function weave.accept_booking_request_with_client(uuid, uuid, uuid, uuid, text) to service_role;

notify pgrst, 'reload schema';
commit;
