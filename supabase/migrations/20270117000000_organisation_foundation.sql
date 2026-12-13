begin;

-- Organisation foundation.
--
-- weave.studios IS the organisation: every operational row already scopes
-- to it with studio_id, and inventing a second organisation table would
-- duplicate the entity the whole app already hangs off. What the studio
-- row lacked was everything that says who the organisation IS and how it
-- is configured, so those facts land here as columns — all nullable, all
-- left unset until an administrator fills them in. Nothing is backfilled
-- with invented identity information.

alter table weave.studios
  add column if not exists trading_name text,
  add column if not exists legal_name text,
  add column if not exists business_category text,
  add column if not exists organization_type text,
  add column if not exists description text,
  add column if not exists official_email text,
  add column if not exists phone text,
  add column if not exists website text,
  add column if not exists address text,
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists country text,
  add column if not exists registration_number text,
  add column if not exists tax_id text,
  add column if not exists logo_path text,
  add column if not exists secondary_logo_path text,
  add column if not exists brand_primary_color text,
  add column if not exists brand_secondary_color text,
  add column if not exists brand_description text,
  add column if not exists social_links jsonb not null default '{}'::jsonb,
  add column if not exists currency text,
  add column if not exists timezone text,
  add column if not exists date_format text,
  add column if not exists time_format text,
  add column if not exists default_working_days integer[],
  add column if not exists default_start_time text,
  add column if not exists default_end_time text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'studios_currency_valid') then
    alter table weave.studios add constraint studios_currency_valid
      check (currency is null or currency ~ '^[A-Z]{3}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'studios_timezone_valid') then
    alter table weave.studios add constraint studios_timezone_valid
      check (timezone is null or btrim(timezone) <> '');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'studios_date_format_valid') then
    alter table weave.studios add constraint studios_date_format_valid
      check (date_format is null or date_format in ('YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'studios_time_format_valid') then
    alter table weave.studios add constraint studios_time_format_valid
      check (time_format is null or time_format in ('12h', '24h'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'studios_brand_primary_valid') then
    alter table weave.studios add constraint studios_brand_primary_valid
      check (brand_primary_color is null or brand_primary_color ~ '^#[0-9a-fA-F]{6}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'studios_brand_secondary_valid') then
    alter table weave.studios add constraint studios_brand_secondary_valid
      check (brand_secondary_color is null or brand_secondary_color ~ '^#[0-9a-fA-F]{6}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'studios_default_days_valid') then
    alter table weave.studios add constraint studios_default_days_valid
      check (default_working_days is null
        or (cardinality(default_working_days) between 1 and 7
          and default_working_days <@ array[1,2,3,4,5,6,7]));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'studios_default_times_valid') then
    alter table weave.studios add constraint studios_default_times_valid
      check (
        (default_start_time is null or default_start_time ~ '^\d{2}:\d{2}$')
        and (default_end_time is null or default_end_time ~ '^\d{2}:\d{2}$')
        and (default_start_time is null or default_end_time is null
          or default_end_time > default_start_time)
      );
  end if;
end $$;

comment on column weave.studios.currency is
  'The organisation''s default currency for new invoices. Every invoice
   still carries its own currency; this only supplies the fallback.';
comment on column weave.studios.timezone is
  'The organisation''s local timezone (an IANA name). Attendance dates
   and lateness are read in it; null means the server''s local time.';
comment on column weave.studios.logo_path is
  'Organisation logo in the weave-files bucket, under this studio''s
   prefix. For public-facing surfaces; the app shell may show it too.';

create table if not exists weave.organization_locations (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references weave.studios(id) on delete cascade,
  name text not null,
  type text,
  address text,
  city text,
  state text,
  country text,
  email text,
  phone text,
  is_primary boolean not null default false,
  status text not null default 'active'
    check (status in ('active', 'inactive')),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

create unique index if not exists organization_locations_one_primary
  on weave.organization_locations (studio_id)
  where is_primary and status = 'active';
create index if not exists organization_locations_studio
  on weave.organization_locations (studio_id, status);

alter table weave.organization_locations enable row level security;

-- Founders are owners. The backfill in the people-organisation migration
-- marked the founders who existed then; a studio founded after it would
-- otherwise be born ownerless, its founder a plain staff row.
create or replace function weave.found_studio(
  p_auth_user_id uuid,
  p_email        text,
  p_studio_name  text,
  p_person_name  text
) returns table (studio_id uuid, person_id uuid)
language plpgsql
security definer
set search_path = weave, public
as $$
declare
  v_studio uuid;
  v_person uuid;
begin
  if p_auth_user_id is null then
    raise exception 'found_studio needs an account to attach the studio to';
  end if;
  if btrim(coalesce(p_studio_name, '')) = '' then
    raise exception 'A studio needs a name';
  end if;

  select p.studio_id, p.id into v_studio, v_person
  from weave.people p
  where p.auth_user_id = p_auth_user_id
  order by p.created_at
  limit 1;

  if v_studio is not null then
    studio_id := v_studio;
    person_id := v_person;
    return next;
    return;
  end if;

  insert into weave.studios (name)
  values (btrim(p_studio_name))
  returning id into v_studio;

  insert into weave.people (studio_id, name, email, auth_user_id, joined_at, system_role, employee_code)
  values (
    v_studio,
    coalesce(nullif(btrim(p_person_name), ''), btrim(p_studio_name)),
    lower(btrim(p_email)),
    p_auth_user_id,
    now(),
    'owner',
    'EMP-001'
  )
  returning id into v_person;

  studio_id := v_studio;
  person_id := v_person;
  return next;
end $$;

revoke all on function weave.found_studio(uuid, text, text, text) from public, anon;
grant execute on function weave.found_studio(uuid, text, text, text) to service_role;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
