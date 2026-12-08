begin;

-- A form's requested date remains separate from the confirmed shoot date.
-- Save it with the form response in the same transaction as the booking.
create or replace function weave.start_studio_booking_with_form(
  p_studio_id uuid, p_actor_id uuid, p_booking_id uuid, p_booking jsonb, p_invoice jsonb,
  p_form_id uuid, p_form_revision timestamptz, p_answers jsonb
) returns boolean
language plpgsql set search_path = ''
as $$
declare
  v_title text;
  v_ask_date boolean;
begin
  if not weave.start_studio_booking(
    p_studio_id, p_actor_id, p_booking_id,
    p_booking || jsonb_build_object('form_id', p_form_id, 'form_revision', p_form_revision, 'form_answers', p_answers),
    p_invoice
  ) then
    return false;
  end if;

  select title, ask_date into v_title, v_ask_date from weave.booking_forms
  where studio_id = p_studio_id and id = p_form_id and updated_at = p_form_revision
  for share;
  if not found then
    raise exception 'The booking form changed or is unavailable. Reload the form and try again.';
  end if;

  update weave.bookings
  set request_form_id = p_form_id,
      asked_for = case when v_ask_date then (p_booking->>'asked_for')::date end,
      form_submission = jsonb_build_object('title', v_title, 'answers', p_answers)
  where studio_id = p_studio_id and id = p_booking_id;
  return true;
end;
$$;

commit;
