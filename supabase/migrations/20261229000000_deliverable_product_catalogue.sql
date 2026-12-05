begin;

-- Enrich the deliverables already referenced by packages and price lists.
-- Existing products can be categorized once the studio has reviewed them.
alter table weave.deliverables
  add column if not exists category text check (category in ('photography', 'video', 'printing', 'design')),
  add column if not exists description text,
  add column if not exists unit_label text,
  add column if not exists library_key text;

create unique index if not exists deliverables_studio_library_key
  on weave.deliverables (studio_id, library_key);

create unique index if not exists deliverables_studio_id_id
  on weave.deliverables (studio_id, id);

-- A product can show several examples, independently of the package it appears in.
create table if not exists weave.deliverable_samples (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  deliverable_id uuid not null,
  storage_path text not null unique,
  kind text not null check (kind in ('image', 'video')),
  created_at timestamptz not null default now(),
  foreign key (studio_id, deliverable_id)
    references weave.deliverables (studio_id, id) on delete cascade
);

create index if not exists deliverable_samples_product
  on weave.deliverable_samples (studio_id, deliverable_id, created_at, id);
alter table weave.deliverable_samples enable row level security;
grant select, insert, delete on weave.deliverable_samples to service_role;

notify pgrst, 'reload schema';
commit;
