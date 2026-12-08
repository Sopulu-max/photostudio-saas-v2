begin;

-- A studio's intake design. Submissions are booking requests on weave.bookings.
create table if not exists weave.booking_forms (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references weave.studios(id) on delete cascade,
  public_token uuid not null unique default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  introduction text not null default '' check (length(introduction) <= 1800),
  ask_date boolean not null default true,
  ask_details boolean not null default true,
  fields jsonb not null default '[]'::jsonb
    check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) <= 20),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (studio_id, id)
);
alter table weave.booking_forms enable row level security;
revoke all on weave.booking_forms from public, anon, authenticated;
grant select, insert, update on weave.booking_forms to service_role;
create index if not exists booking_forms_studio on weave.booking_forms(studio_id, created_at desc);
drop trigger if exists booking_forms_touch on weave.booking_forms;
create trigger booking_forms_touch before update on weave.booking_forms
  for each row execute function weave.touch_updated_at();

alter table weave.bookings
  add column if not exists request_form_id uuid,
  add column if not exists form_submission jsonb;
alter table weave.bookings drop constraint if exists bookings_request_form_studio_fkey;
alter table weave.bookings add constraint bookings_request_form_studio_fkey
  foreign key (studio_id, request_form_id) references weave.booking_forms(studio_id, id);
create index if not exists bookings_request_form on weave.bookings(studio_id, request_form_id)
  where request_form_id is not null;
comment on column weave.bookings.form_submission is
  'The booking form title, question labels, and answers at submission. Form edits leave earlier requests intact.';

-- Publishing, changing, or closing a link is serialized with submission.
-- The person, booking request, and its activity event are written together.
create or replace function weave.submit_studio_booking_form(
  p_token uuid, p_revision timestamptz, p_name text, p_email text,
  p_details text, p_date date, p_answers jsonb
) returns text language plpgsql set search_path = '' as $$
declare
  v_form weave.booking_forms;
  v_person uuid;
  v_booking uuid;
  v_token text := replace(gen_random_uuid()::text, '-', '');
  v_snapshot jsonb;
begin
  select * into v_form from weave.booking_forms
    where public_token = p_token and published_at is not null and updated_at = p_revision
    for share;
  if not found then raise exception 'Booking form unavailable or changed'; end if;

  v_snapshot := jsonb_build_object('title', v_form.title, 'answers', p_answers);
  insert into weave.people(studio_id, name, email)
    values (v_form.studio_id, p_name, p_email) returning id into v_person;
  insert into weave.bookings(
    studio_id, client_id, wants, asked_for, turn, requested_at,
    request_token, request_form_id, form_submission
  ) values (
    v_form.studio_id, v_person, case when v_form.ask_details then p_details end,
    case when v_form.ask_date then p_date end, 'us', now(),
    v_token, v_form.id, v_snapshot
  ) returning id into v_booking;
  insert into weave.events(studio_id, subject_type, subject_id, action, actor_id, payload)
    values (v_form.studio_id, 'booking', v_booking, 'requested', v_person,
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
