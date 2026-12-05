begin;

-- A submitted question and answer belong to the booking that received them.
-- Copy the prompt and its answer kind so editing or removing an offering
-- cannot change the meaning of an earlier request.
alter table weave.bookings
  add column if not exists package_answers jsonb not null default '[]'::jsonb
  check (jsonb_typeof(package_answers) = 'array');

comment on column weave.bookings.package_answers is
  'Package questions and answers as submitted with the booking request, in form order.';

notify pgrst, 'reload schema';
commit;
