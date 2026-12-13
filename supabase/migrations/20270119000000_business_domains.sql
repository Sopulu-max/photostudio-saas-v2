begin;

-- Business domains, service categories and capabilities.
--
-- A DOMAIN is a broad area of activity an organisation chooses to work in,
-- in the organisation's own words — Photography, Videography, Printing, or
-- something no other studio would call it. Domains are configuration, not
-- identity and not permission: activating one grants nothing, switches no
-- module on and changes no system role. A domain only CLASSIFIES what the
-- studio already sells, through the join tables below.
--
-- Nothing is seeded. Suggested domains live in the interface as one-click
-- starting points only; a custom domain is a first-class row here, never a
-- value forced into a fixed list. The photography-flavoured vocabulary this
-- replaces (a hard-coded deliverable category enum) stays where it belongs —
-- how a deliverable is fulfilled — and is not extended by this migration.
--
-- Associations are MANY-TO-MANY on purpose. A package may serve several
-- domains (a wedding package is Photography and Videography at once), and a
-- rigid single-domain foreign key on the offering would forbid exactly that.
-- History is not rewritten: deactivating a domain hides it from pickers but
-- its classifications remain, the way an inactive location remains a fact.

create table if not exists weave.business_domains (
  id          uuid primary key default gen_random_uuid(),
  studio_id   uuid not null references weave.studios(id) on delete cascade,
  name        text not null check (btrim(name) <> ''),
  description text,
  status      text not null default 'active'
                check (status in ('active', 'inactive')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- One name per studio, compared the way a person would compare it.
create unique index if not exists business_domains_one_name
  on weave.business_domains (studio_id, lower(btrim(name)));
create index if not exists business_domains_studio
  on weave.business_domains (studio_id, status, name);

comment on table weave.business_domains is
  'Broad areas of activity this organisation works in. Classification only —
   a domain grants no permission and enables no module.';

create table if not exists weave.service_categories (
  id         uuid primary key default gen_random_uuid(),
  studio_id  uuid not null references weave.studios(id) on delete cascade,
  domain_id  uuid not null references weave.business_domains(id) on delete cascade,
  name       text not null check (btrim(name) <> ''),
  status     text not null default 'active'
               check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A category groups offerings INSIDE one domain, so its name only has to be
-- unique there. "Commercial" under Videography and under Photography can be
-- two different facts.
create unique index if not exists service_categories_one_name
  on weave.service_categories (studio_id, domain_id, lower(btrim(name)));
create index if not exists service_categories_studio
  on weave.service_categories (studio_id, domain_id, status);

comment on table weave.service_categories is
  'How offerings are grouped inside a domain. A category belongs to exactly
   one domain; an offering may carry many domains and at most one category.';

create table if not exists weave.business_capabilities (
  id         uuid primary key default gen_random_uuid(),
  studio_id  uuid not null references weave.studios(id) on delete cascade,
  domain_id  uuid references weave.business_domains(id) on delete set null,
  name       text not null check (btrim(name) <> ''),
  status     text not null default 'active'
               check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists business_capabilities_one_name
  on weave.business_capabilities (studio_id, lower(btrim(name)));
create index if not exists business_capabilities_studio
  on weave.business_capabilities (studio_id, status, name);

comment on table weave.business_capabilities is
  'Named abilities the organisation offers (drone filming, studio rental),
   optionally linked to the domain they belong to.';

-- Packages keep their own pages and their own editor; domains classify them
-- from the side. The join rows die with either side, because a classification
-- of a package that no longer exists is not a fact about anything.
create table if not exists weave.package_domains (
  studio_id  uuid not null references weave.studios(id) on delete cascade,
  package_id uuid not null references weave.packages(id) on delete cascade,
  domain_id  uuid not null references weave.business_domains(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (package_id, domain_id)
);
create index if not exists package_domains_studio
  on weave.package_domains (studio_id, domain_id);

create table if not exists weave.product_domains (
  studio_id  uuid not null references weave.studios(id) on delete cascade,
  product_id uuid not null references weave.products(id) on delete cascade,
  domain_id  uuid not null references weave.business_domains(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (product_id, domain_id)
);
create index if not exists product_domains_studio
  on weave.product_domains (studio_id, domain_id);

-- The one category a package carries, if any. Set null when the category is
-- removed: losing a classification must never lose the package.
alter table weave.packages
  add column if not exists service_category_id uuid
    references weave.service_categories(id) on delete set null;

alter table weave.business_domains enable row level security;
alter table weave.service_categories enable row level security;
alter table weave.business_capabilities enable row level security;
alter table weave.package_domains enable row level security;
alter table weave.product_domains enable row level security;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
