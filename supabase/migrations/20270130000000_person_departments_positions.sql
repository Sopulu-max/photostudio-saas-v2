begin;

-- A person can belong to several departments and hold several positions.
--
-- `people.department_id` and `people.position_id` held exactly one of each,
-- so assigning a second department or position silently replaced the
-- first: the editor's dropdown could only ever say where somebody had been
-- moved to, never everywhere they belong. Membership is a relationship
-- with more than one row per person, so it becomes two junction tables —
-- the same shape `crew` already uses for "who is on this booking".
--
-- Every position still belongs to exactly one department
-- (`positions.department_id` is unchanged): a position is a job inside a
-- department. Holding a position therefore also means belonging to that
-- position's department; the assignment writers maintain that union, so
-- the rows here never disagree about it.
--
-- Backfilled from the single columns in every studio, then the columns go.
-- Keeping both would leave two places for one fact to be changed in.

create table if not exists weave.people_departments (
  studio_id    uuid not null references weave.studios(id) on delete cascade,
  person_id    uuid not null references weave.people(id) on delete cascade,
  department_id uuid not null references weave.departments(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (person_id, department_id)
);
create index if not exists people_departments_studio_department
  on weave.people_departments (studio_id, department_id);
create index if not exists people_departments_studio_person
  on weave.people_departments (studio_id, person_id);

comment on table weave.people_departments is
  'The departments a team member belongs to. Several per person: joining a
   department never removes another.';

alter table weave.people_departments enable row level security;

create table if not exists weave.people_positions (
  studio_id   uuid not null references weave.studios(id) on delete cascade,
  person_id   uuid not null references weave.people(id) on delete cascade,
  position_id uuid not null references weave.positions(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (person_id, position_id)
);
create index if not exists people_positions_studio_position
  on weave.people_positions (studio_id, position_id);
create index if not exists people_positions_studio_person
  on weave.people_positions (studio_id, person_id);

comment on table weave.people_positions is
  'The positions a team member holds. Several per person: taking a new
   position never removes another. Holding a position also means belonging
   to that position''s department (see people_departments).';

alter table weave.people_positions enable row level security;

insert into weave.people_departments (studio_id, person_id, department_id)
select studio_id, id, department_id from weave.people where department_id is not null
on conflict (person_id, department_id) do nothing;

insert into weave.people_positions (studio_id, person_id, position_id)
select studio_id, id, position_id from weave.people where position_id is not null
on conflict (person_id, position_id) do nothing;

alter table weave.people drop column if exists department_id;
alter table weave.people drop column if exists position_id;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
