begin;

alter table weave.studios add column if not exists default_booking_form_id uuid;
alter table weave.studios drop constraint if exists studios_default_booking_form_fkey;
alter table weave.studios add constraint studios_default_booking_form_fkey
  foreign key (id, default_booking_form_id) references weave.booking_forms(studio_id, id);
comment on column weave.studios.default_booking_form_id is
  'The form used initially for staff-created bookings. Null selects the standard booking form.';
comment on column weave.bookings.form_submission is
  'The booking form title, question labels, and answers at submission. Form edits leave earlier responses intact.';

-- Run the existing booking, invoice and payment write in the same transaction
-- as the form snapshot. The original idempotency hash includes the form input.
create or replace function weave.start_studio_booking_with_form(
  p_studio_id uuid, p_actor_id uuid, p_booking_id uuid, p_booking jsonb, p_invoice jsonb,
  p_form_id uuid, p_form_revision timestamptz, p_answers jsonb
) returns boolean
language plpgsql set search_path = ''
as $$
declare
  v_title text;
begin
  if not weave.start_studio_booking(
    p_studio_id, p_actor_id, p_booking_id,
    p_booking || jsonb_build_object('form_id', p_form_id, 'form_revision', p_form_revision, 'form_answers', p_answers),
    p_invoice
  ) then
    return false;
  end if;

  select title into v_title from weave.booking_forms
  where studio_id = p_studio_id and id = p_form_id and updated_at = p_form_revision
  for share;
  if not found then
    raise exception 'The booking form changed or is unavailable. Reload the form and try again.';
  end if;

  update weave.bookings
  set request_form_id = p_form_id,
      form_submission = jsonb_build_object('title', v_title, 'answers', p_answers)
  where studio_id = p_studio_id and id = p_booking_id;
  return true;
end;
$$;

revoke execute on function weave.start_studio_booking_with_form(uuid, uuid, uuid, jsonb, jsonb, uuid, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function weave.start_studio_booking_with_form(uuid, uuid, uuid, jsonb, jsonb, uuid, timestamptz, jsonb)
  to service_role;
notify pgrst, 'reload schema';
commit;
