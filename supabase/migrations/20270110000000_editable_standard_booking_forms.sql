begin;

alter table weave.booking_forms add column if not exists is_standard boolean not null default false;
create unique index if not exists booking_forms_standard_per_studio
  on weave.booking_forms(studio_id) where is_standard;
comment on column weave.booking_forms.is_standard is
  'The editable form supplied when a studio is created. Used when the studio has no explicit default booking form.';

create or replace function weave.add_standard_booking_form() returns trigger
language plpgsql set search_path = ''
as $$
begin
  insert into weave.booking_forms (studio_id, title, ask_date, is_standard)
  values (new.id, 'Standard booking form', false, true)
  on conflict (studio_id) where is_standard do nothing;
  return new;
end;
$$;

drop trigger if exists studios_standard_booking_form on weave.studios;
create trigger studios_standard_booking_form after insert on weave.studios
  for each row execute function weave.add_standard_booking_form();

insert into weave.booking_forms (studio_id, title, ask_date, is_standard)
select id, 'Standard booking form', false, true from weave.studios
on conflict (studio_id) where is_standard do nothing;

notify pgrst, 'reload schema';
commit;
