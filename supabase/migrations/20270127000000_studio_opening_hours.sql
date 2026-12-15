begin;

-- Opening and closing hours are the studio's, not each member's.
--
-- A member's form now records only WHICH days they work
-- (people.working_days, 20270126000000). The hours of those days are the
-- organisation's opening and closing times in Business Configuration
-- (studios.default_start_time / default_end_time), read live wherever
-- attendance derives a standing -- change the studio's hours once and
-- every member's expected start moves with it, instead of twenty stale
-- per-person copies. The grace period is likewise one studio-wide
-- constant in code. The per-person time columns go.

alter table weave.people
  drop column if exists schedule_start_time,
  drop column if exists schedule_end_time,
  drop column if exists schedule_grace_minutes;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
