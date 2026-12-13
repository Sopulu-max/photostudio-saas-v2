begin;

-- People & organisational management, phase 1.
--
-- Employees are the people a studio employs: the same weave.people rows,
-- separated from clients by joined_at, exactly as today. Departments and
-- positions are new reference data a studio configures; employment facts
-- (department, position, manager, type, code, suspension) live on the
-- person. Nothing here is stored that an edge can supply later, and the
-- legacy free-text role column stays as a fallback until a position is
-- assigned.

create table if not exists weave.departments (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references weave.studios(id) on delete cascade,
  name text not null,
  description text,
  head_person_id uuid references weave.people(id) on delete set null,
  status text not null default 'active'
    check (status in ('active', 'inactive')),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

create unique index if not exists departments_studio_name_lower
  on weave.departments (studio_id, lower(name));
create index if not exists departments_studio
  on weave.departments (studio_id, status);

comment on column weave.departments.head_person_id is
  'The employee who leads this department. A leadership fact about the
   department, not an application permission.';

create table if not exists weave.positions (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references weave.studios(id) on delete cascade,
  department_id uuid not null references weave.departments(id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'active'
    check (status in ('active', 'inactive')),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

create unique index if not exists positions_department_title_lower
  on weave.positions (department_id, lower(title));
create index if not exists positions_studio
  on weave.positions (studio_id, status);

comment on column weave.positions.department_id is
  'Every position belongs to a department. A position is a job, never an
   application permission.';

alter table weave.people
  add column if not exists department_id uuid references weave.departments(id) on delete set null,
  add column if not exists position_id uuid references weave.positions(id) on delete set null,
  add column if not exists manager_id uuid references weave.people(id) on delete set null,
  add column if not exists employee_code text,
  add column if not exists employment_type text,
  add column if not exists address text,
  add column if not exists suspended_at timestamp with time zone,
  add column if not exists system_role text not null default 'staff';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'people_employment_type_valid') then
    alter table weave.people add constraint people_employment_type_valid
      check (employment_type is null or employment_type in
        ('full-time', 'part-time', 'contract', 'freelance', 'temporary'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'people_system_role_valid') then
    alter table weave.people add constraint people_system_role_valid
      check (system_role in ('owner', 'admin', 'manager', 'staff'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'people_manager_not_self') then
    alter table weave.people add constraint people_manager_not_self
      check (manager_id is null or manager_id <> id);
  end if;
end $$;

create unique index if not exists people_employee_code_studio
  on weave.people (studio_id, employee_code) where employee_code is not null;
create index if not exists people_department
  on weave.people (studio_id, department_id);
create index if not exists people_position
  on weave.people (studio_id, position_id);
create index if not exists people_manager
  on weave.people (studio_id, manager_id);

comment on column weave.people.department_id is
  'The department this employee belongs to. Null until assigned; an
   employee with no department is unassigned, not department-less by
   accident of a default.';
comment on column weave.people.position_id is
  'The configured position this employee occupies. The legacy free-text
   role column remains as a fallback until a position is assigned.';
comment on column weave.people.manager_id is
  'Who this employee reports to. Independent of department membership:
   a lead in one department may report to a manager in another.';
comment on column weave.people.employee_code is
  'The studio''s own identifier for this employee, unique within the
   studio. Generated when the employee is added.';
comment on column weave.people.suspended_at is
  'When employment was suspended, or null. Suspension removes app access
   and crew-picker eligibility like leaving does, while the row and its
   history stay. Employment status is derived: left_at set means
   inactive, suspended_at set means suspended, otherwise active.';
comment on column weave.people.system_role is
  'What this person may do inside the application, independent of their
   position. A Lead Photographer is staff here, however senior the job.';

-- The founder of each studio is its owner: the first account-linked person
-- the studio ever had. found_studio created exactly that row, unmarked.
do $$
declare
  r record;
begin
  for r in select distinct studio_id from weave.people where auth_user_id is not null loop
    update weave.people
    set system_role = 'owner'
    where id = (
      select id from weave.people
      where studio_id = r.studio_id and auth_user_id is not null
      order by created_at asc
      limit 1
    );
  end loop;
end $$;

-- Employee codes for the people already employed, in joined order.
with coded as (
  select id,
    row_number() over (partition by studio_id order by joined_at asc nulls last, created_at asc) as seq
  from weave.people
  where joined_at is not null
)
update weave.people p
set employee_code = 'EMP-' || lpad(coded.seq::text, 3, '0')
from coded
where p.id = coded.id and p.employee_code is null;

alter table weave.departments enable row level security;
alter table weave.positions enable row level security;

commit;
