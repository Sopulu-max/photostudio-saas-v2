begin;

-- Working days live on the member, and schedules are gone.
--
-- A work schedule was a shared template a member was assigned to. In use it
-- only ever answered one question per person -- which days does THIS member
-- work, from when to when, with what grace -- and the template indirection
-- made that fact hard to find: members ended up with no schedule assigned
-- at all while the templates sat in a separate screen. The fact now lives
-- on the person row itself, entered on the member form: tick Mon-Sun,
-- unticked days are off. Attendance, profiles and summaries derive from
-- the person's own week.
--
-- Assigned templates are copied onto their people first (active ones only;
-- an inactive assignment already read as no schedule). Then the template
-- table and the assignment column go.

alter table weave.people
  add column if not exists working_days integer[],
  add column if not exists schedule_start_time text,
  add column if not exists schedule_end_time text,
  add column if not exists schedule_grace_minutes integer;

update weave.people p
set working_days = s.days,
    schedule_start_time = s.start_time,
    schedule_end_time = s.end_time,
    schedule_grace_minutes = s.grace_minutes
from weave.work_schedules s
where p.work_schedule_id = s.id and s.status = 'active';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'people_working_days_valid') then
    alter table weave.people add constraint people_working_days_valid
      check (working_days is null
        or (cardinality(working_days) between 1 and 7
          and working_days <@ array[1,2,3,4,5,6,7]));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'people_schedule_times_valid') then
    alter table weave.people add constraint people_schedule_times_valid
      check (
        (schedule_start_time is null or schedule_start_time ~ '^\d{2}:\d{2}$')
        and (schedule_end_time is null or schedule_end_time ~ '^\d{2}:\d{2}$')
        and (schedule_start_time is null or schedule_end_time is null
          or schedule_end_time > schedule_start_time)
        and (schedule_grace_minutes is null or schedule_grace_minutes >= 0)
      );
  end if;
end $$;

comment on column weave.people.working_days is
  'ISO weekdays (1=Mon..7=Sun) this member works, entered on the member
   form. Null means no working pattern recorded yet -- attendance reads
   that as its own honest standing, never as a day off.';

alter table weave.people drop column if exists work_schedule_id;
drop table if exists weave.work_schedules;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
