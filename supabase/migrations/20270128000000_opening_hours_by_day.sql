begin;

-- Opening hours are per weekday.
--
-- One opening time and one closing time for the whole week cannot say
-- "Saturday is a short day". The studio's hours are now a short list --
-- one entry per weekday the studio opens, each with its own open and
-- close; a weekday with no entry is a closed day. Every member's working
-- week reads its hours from here, day by day.
--
-- Existing configuration carries over exactly: the studio's old default
-- working days become its open days at its old default hours. Studios
-- that never set them open Mon-Fri at the long-standing fallback hours,
-- matching what the member forms always offered.

alter table weave.studios
  add column if not exists opening_hours jsonb not null default '[]'::jsonb;

-- A studio founded from now on opens Mon-Fri at the fallback hours until
-- its administrator says otherwise; an empty list would read as closed
-- every day, which no new studio means.
alter table weave.studios alter column opening_hours set default '[{"day":1,"open":"08:00","close":"17:00"},{"day":2,"open":"08:00","close":"17:00"},{"day":3,"open":"08:00","close":"17:00"},{"day":4,"open":"08:00","close":"17:00"},{"day":5,"open":"08:00","close":"17:00"}]'::jsonb;

update weave.studios s
set opening_hours = coalesce(
  (
    select jsonb_agg(
      jsonb_build_object(
        'day', d,
        'open', coalesce(s.default_start_time, '08:00'),
        'close', coalesce(s.default_end_time, '17:00')
      )
      order by d
    )
    from unnest(coalesce(s.default_working_days, array[1, 2, 3, 4, 5])) as d
  ),
  '[]'::jsonb
)
where s.opening_hours = '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'studios_opening_hours_array') then
    alter table weave.studios add constraint studios_opening_hours_array
      check (jsonb_typeof(opening_hours) = 'array');
  end if;
end $$;

comment on column weave.studios.opening_hours is
  'The studio''s opening hours by weekday: [{day: 1=Monday..7=Sunday,
   open: "HH:MM", close: "HH:MM"}]. A weekday with no entry is closed.
   Every member''s working week reads its hours from here.';

alter table weave.studios
  drop column if exists default_working_days,
  drop column if exists default_start_time,
  drop column if exists default_end_time;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
