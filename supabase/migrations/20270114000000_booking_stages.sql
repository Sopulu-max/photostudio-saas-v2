begin;

-- Booking production stage is independent of `turn` (whose meaning is whose
-- action is next). A stage is a studio-edited reading, not a transition gate.
alter table weave.bookings
  add column stage text not null default 'booked';

update weave.bookings
set stage = 'enquiry'
where requested_at is not null and accepted_at is null;

alter table weave.bookings
  add constraint bookings_stage_valid
    check (stage in ('enquiry', 'booked', 'selected', 'editing', 'completed', 'delivered'));

comment on column weave.bookings.stage is
  'The studio''s current production stage. Freely changeable among enquiry, booked, selected, editing, completed, and delivered; independent of turn.';

-- Stage changes are checked against the active studio member and written with
-- their event in one transaction. No stage is privileged by its position.
create or replace function weave.change_booking_stage(
  p_studio_id uuid, p_actor_id uuid, p_booking_id uuid, p_stage text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_previous text;
begin
  perform 1 from weave.people
    where id = p_actor_id and studio_id = p_studio_id
      and joined_at is not null and left_at is null;
  if not found then raise exception 'Sign in to change a booking stage.'; end if;

  if p_stage is null or p_stage not in ('enquiry', 'booked', 'selected', 'editing', 'completed', 'delivered') then
    raise exception 'Select a valid booking stage.';
  end if;

  select stage into v_previous from weave.bookings
    where id = p_booking_id and studio_id = p_studio_id
    for update;
  if not found then raise exception 'That booking is not in this studio.'; end if;

  if v_previous is distinct from p_stage then
    update weave.bookings set stage = p_stage
      where id = p_booking_id and studio_id = p_studio_id;
    insert into weave.events (studio_id, subject_type, subject_id, action, actor_id, payload)
      values (p_studio_id, 'booking', p_booking_id, 'stage_changed', p_actor_id,
        jsonb_build_object('from', v_previous, 'to', p_stage));
  end if;

  return p_stage;
end;
$$;

revoke execute on function weave.change_booking_stage(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function weave.change_booking_stage(uuid, uuid, uuid, text) to service_role;

-- Public booking-form submissions begin as enquiries. Staff-created bookings
-- use the column default, Booked.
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
    studio_id, requester_name, requester_email, wants, asked_for, turn, stage, requested_at,
    request_token, request_form_id, form_submission
  ) values (
    v_form.studio_id, p_name, nullif(btrim(p_email), ''), case when v_form.ask_details then p_details end,
    case when v_form.ask_date then p_date end, 'us', 'enquiry', now(), v_token, v_form.id,
    jsonb_build_object('title', v_form.title, 'answers', p_answers)
  ) returning id into v_booking;
  insert into weave.events(studio_id, subject_type, subject_id, action, payload)
    values (v_form.studio_id, 'booking', v_booking, 'requested',
      jsonb_build_object('form_id', v_form.id, 'form_title', v_form.title));
  return v_token;
end;
$$;

revoke execute on function weave.submit_studio_booking_form(uuid, timestamptz, text, text, text, date, jsonb)
  from public, anon, authenticated;
grant execute on function weave.submit_studio_booking_form(uuid, timestamptz, text, text, text, date, jsonb)
  to service_role;

notify pgrst, 'reload schema';
commit;
