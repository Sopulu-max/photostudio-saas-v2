begin;

-- People & organisational management, phase 2: work schedules and attendance.
--
-- A schedule says when an employee is expected; an attendance row says what
-- happened on one day. Absence is never stored by a job: it is derived at
-- read time from a working day with no record, so a schedule change never
-- rewrites history. Corrections keep their own audit rows — the previous
-- values are preserved, never silently overwritten.

create table if not exists weave.work_schedules (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references weave.studios(id) on delete cascade,
  name text not null,
  -- ISO weekdays: 1 = Monday .. 7 = Sunday.
  days integer[] not null,
  -- Local clock times, "HH:MM".
  start_time text not null,
  end_time text not null,
  grace_minutes integer not null default 15 check (grace_minutes >= 0),
  status text not null default 'active'
    check (status in ('active', 'inactive')),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint work_schedules_days_valid
    check (cardinality(days) between 1 and 7 and days <@ array[1,2,3,4,5,6,7]),
  constraint work_schedules_times_valid
    check (start_time ~ '^\d{2}:\d{2}$' and end_time ~ '^\d{2}:\d{2}$' and end_time > start_time)
);

create index if not exists work_schedules_studio
  on weave.work_schedules (studio_id, status);

alter table weave.people
  add column if not exists work_schedule_id uuid references weave.work_schedules(id) on delete set null;

create index if not exists people_work_schedule
  on weave.people (studio_id, work_schedule_id);

comment on column weave.people.work_schedule_id is
  'The one primary schedule this employee is expected on. Null means no
   schedule assigned yet: no lateness or absence can be derived.';

create table if not exists weave.attendances (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references weave.studios(id) on delete cascade,
  person_id uuid not null references weave.people(id) on delete cascade,
  work_date date not null,
  check_in_at timestamp with time zone,
  check_out_at timestamp with time zone,
  -- Present/late are derived at recording time from the schedule then in
  -- force; half-day/on-leave/absent are recorded judgements.
  status text not null default 'present'
    check (status in ('present', 'late', 'half-day', 'on-leave', 'absent')),
  created_by uuid references weave.people(id) on delete set null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint attendances_checkout_after_checkin
    check (check_out_at is null or check_in_at is null or check_out_at >= check_in_at)
);

create unique index if not exists attendances_person_day
  on weave.attendances (studio_id, person_id, work_date);
create index if not exists attendances_studio_date
  on weave.attendances (studio_id, work_date);

create table if not exists weave.attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references weave.studios(id) on delete cascade,
  attendance_id uuid not null references weave.attendances(id) on delete cascade,
  person_id uuid not null references weave.people(id) on delete cascade,
  previous jsonb not null,
  next jsonb not null,
  corrected_by uuid references weave.people(id) on delete set null,
  reason text not null,
  created_at timestamp with time zone not null default now()
);

create index if not exists attendance_corrections_attendance
  on weave.attendance_corrections (attendance_id, created_at);

comment on column weave.attendance_corrections.previous is
  'The attendance values before the correction, preserved whole so an
   auditor sees what changed without trusting the current row alone.';

alter table weave.work_schedules enable row level security;
alter table weave.attendances enable row level security;
alter table weave.attendance_corrections enable row level security;

commit;
