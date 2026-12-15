begin;

-- A booking can be FOR more than one occasion, each with its own day.
--
-- The spine says occasions are the things that happen ON a booking. Until
-- now a booking held exactly one word and one day for them, on its own row,
-- so an engagement shoot and the wedding itself were two bookings. The word
-- and the day are properties of the booking, not a schedule beside it: a
-- row here carries no crew, no time and no status, and `scheduled_for`
-- remains the day the studio works. Several of these rows on one booking
-- are several things the booking is for -- "Engagement" on the second,
-- "Wedding" on the fourteenth.
--
-- FREE TEXT, AS BEFORE. Nothing here is a fixed list of event types, and
-- nothing behaves differently for one word than another. The word is shown
-- exactly as typed.
--
-- Each row must carry at least one fact: a word, a day, or both. A booking
-- with no rows, a row with a word and no day ("Wedding, day to settle") and
-- a row with a day and no word are all real states.

create table if not exists weave.booking_occasions (
  studio_id   uuid not null references weave.studios(id) on delete cascade,
  booking_id  uuid not null references weave.bookings(id) on delete cascade,
  position    integer not null check (position >= 0 and position < 20),
  occasion    text,
  occasion_on date,
  created_at  timestamptz not null default now(),
  primary key (booking_id, position),
  check (occasion_on is not null or (occasion is not null and length(btrim(occasion)) > 0))
);
create index if not exists booking_occasions_studio_booking
  on weave.booking_occasions (studio_id, booking_id, position);
create index if not exists booking_occasions_studio_date
  on weave.booking_occasions (studio_id, occasion_on) where occasion_on is not null;

comment on table weave.booking_occasions is
  'What a booking is for, in the studio''s own words, and the day each '
  'occasion falls on. Rows are properties of the booking in entered order; '
  'they are not schedules -- no crew, no time, no status. scheduled_for on '
  'the booking remains the day the studio works.';

alter table weave.booking_occasions enable row level security;

-- Backfill: the single word and day every booking already holds become its
-- first occasion row, in every studio, before the columns go.
insert into weave.booking_occasions (studio_id, booking_id, position, occasion, occasion_on)
select studio_id, id, 0, nullif(btrim(occasion), ''), occasion_on
from weave.bookings
where occasion_on is not null or (occasion is not null and length(btrim(occasion)) > 0)
on conflict (booking_id, position) do nothing;

create or replace function weave.start_studio_booking(
  p_studio_id uuid, p_actor_id uuid, p_booking_id uuid, p_booking jsonb, p_invoice jsonb
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_input record;
  v_client_id uuid;
  v_client_name text;
  v_invoice_id uuid;
  v_receipt jsonb;
  v_submission text;
  v_package_count integer;
begin
  perform 1 from weave.studios where id = p_studio_id for update;
  perform 1 from weave.people
  where id = p_actor_id and studio_id = p_studio_id and joined_at is not null and left_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'Sign in to start a booking.';
  end if;

  v_submission := encode(sha256(convert_to(jsonb_build_array(p_booking, p_invoice)::text, 'UTF8')), 'hex');
  if exists (select 1 from weave.bookings where studio_id = p_studio_id and id = p_booking_id) then
    if exists (
      select 1 from weave.events
      where studio_id = p_studio_id and subject_type = 'booking' and subject_id = p_booking_id
        and action = 'started' and actor_id = p_actor_id and payload ->> 'submission' = v_submission
    ) then return false; end if;
    raise exception using errcode = 'P0001', message = 'The booking was already saved. Open it to make changes.';
  end if;

  if p_booking ? 'occasions' and jsonb_typeof(p_booking -> 'occasions') <> 'array' then
    raise exception using errcode = 'P0001', message = 'Invalid occasions.';
  end if;
  if jsonb_array_length(coalesce(p_booking -> 'occasions', '[]'::jsonb)) > 20 then
    raise exception using errcode = 'P0001', message = 'A booking can have up to 20 occasions.';
  end if;

  select * into v_input from jsonb_to_record(p_booking) as details(
    client_id uuid, client_name text, client_email text, client_phone text, wants text, package_id uuid, packages jsonb,
    scheduled_for date, at time, crew jsonb
  );

  if v_input.packages is not null then
    if jsonb_typeof(v_input.packages) <> 'array' or v_input.package_id is not null then
      raise exception using errcode = 'P0001', message = 'Invalid package selection.';
    end if;
    if exists (
      select 1 from jsonb_to_recordset(v_input.packages) as line(package_id uuid, quantity integer)
      group by line.package_id
      having line.package_id is null or count(*) <> 1 or min(line.quantity) is null or min(line.quantity) < 1
    ) then
      raise exception using errcode = 'P0001', message = 'Invalid package quantities.';
    end if;
    perform p.id from weave.packages p
    join jsonb_to_recordset(v_input.packages) as line(package_id uuid, quantity integer) on line.package_id = p.id
    where p.studio_id = p_studio_id order by p.id for share of p;
    get diagnostics v_package_count = row_count;
    if v_package_count <> jsonb_array_length(v_input.packages) then
      raise exception using errcode = 'P0001', message = 'A selected package is unavailable.';
    end if;
  end if;

  if v_input.package_id is not null then
    perform 1 from weave.packages where studio_id = p_studio_id and id = v_input.package_id for share;
    if not found then
      raise exception using errcode = 'P0001', message = 'The selected package is unavailable.';
    end if;
  end if;

  if v_input.client_id is null then
    if nullif(btrim(v_input.client_name), '') is null
      or nullif(btrim(v_input.client_phone), '') is null then
      raise exception using errcode = 'P0001', message = 'A client name and phone number are required.';
    end if;
    insert into weave.people (studio_id, name, email, phone)
    values (p_studio_id, v_input.client_name, nullif(btrim(v_input.client_email), ''), v_input.client_phone)
    returning id, name into v_client_id, v_client_name;
  else
    select p.id, p.name into v_client_id, v_client_name from weave.people p
    where p.id = v_input.client_id and p.studio_id = p_studio_id and p.joined_at is null
      and exists (select 1 from weave.bookings b where b.studio_id = p_studio_id and b.client_id = p.id)
    for update of p;
    if not found then
      raise exception using errcode = 'P0001', message = 'The selected client is unavailable.';
    end if;
    update weave.people
    set email = coalesce(nullif(email, ''), nullif(btrim(v_input.client_email), '')),
        phone = coalesce(nullif(phone, ''), nullif(btrim(v_input.client_phone), ''))
    where studio_id = p_studio_id and id = v_client_id
      and (coalesce(email, '') = '' or coalesce(phone, '') = '');
  end if;

  insert into weave.bookings (
    id, studio_id, client_id, wants, package_id, scheduled_for, at, turn, accepted_at, delivery_date
  ) values (
    p_booking_id, p_studio_id, v_client_id, v_input.wants, v_input.package_id,
    v_input.scheduled_for, v_input.at,
    case when v_input.scheduled_for is null then 'us' else 'scheduled' end, now(), nullif(p_booking->>'delivery_date', '')::date
  );

  -- What the booking is for, as entered. A row carrying neither a word nor
  -- a day is not an occasion and is not written.
  insert into weave.booking_occasions (studio_id, booking_id, position, occasion, occasion_on)
  select p_studio_id, p_booking_id, (line.ordinality - 1)::integer,
    nullif(btrim(line.item ->> 'occasion'), ''), nullif(line.item ->> 'occasion_on', '')::date
  from jsonb_array_elements(coalesce(p_booking -> 'occasions', '[]'::jsonb))
    with ordinality as line(item, ordinality)
  where nullif(btrim(line.item ->> 'occasion'), '') is not null
    or nullif(line.item ->> 'occasion_on', '') is not null;

  insert into weave.booking_packages (studio_id, booking_id, package_id, position, quantity, name, unit_price_minor, currency)
  select p_studio_id, p_booking_id, p.id, line.ordinality, line.quantity, p.name, p.price, upper(btrim(p.currency))
  from rows from (jsonb_to_recordset(v_input.packages) as (package_id uuid, quantity integer))
    with ordinality as line(package_id, quantity, ordinality)
  join weave.packages p on p.id = line.package_id and p.studio_id = p_studio_id;

  if weave.booking_promised_pictures(p_studio_id, p_booking_id) > 100000 then
    raise exception using errcode = 'P0001', message = 'The selected quantities exceed the gallery limit of 100,000 images.';
  end if;

  insert into weave.crew (studio_id, booking_id, person_id)
  select distinct p_studio_id, p_booking_id, person.id
  from jsonb_to_recordset(v_input.crew) as mate(person_id uuid, role text)
  join weave.people person on person.id = mate.person_id and person.studio_id = p_studio_id
  where person.joined_at is not null and person.left_at is null;


  -- Business-domain classification, resolved by the caller (the booking
  -- form's binding and/or the studio's explicit choice at intake) and
  -- validated studio-side before the call. Joined against THIS studio's
  -- domains here so a stray id can never classify another studio's booking.
  -- A categorized booking stands in its category's domain by construction.
  insert into weave.booking_domains (studio_id, booking_id, domain_id)
  select distinct p_studio_id, p_booking_id, d.id
  from weave.service_domains d
  where d.studio_id = p_studio_id
    and (
      d.id = any (select (value #>> '{}')::uuid from jsonb_array_elements(coalesce(p_booking->'domain_ids', '[]'::jsonb)) as value)
      or d.id = (select c.domain_id from weave.service_categories c
                 where c.id = nullif(p_booking->>'service_category_id', '')::uuid
                   and c.studio_id = p_studio_id)
    );

  update weave.bookings b set service_category_id = c.id
  from weave.service_categories c
  where b.id = p_booking_id and b.studio_id = p_studio_id
    and c.id = nullif(p_booking->>'service_category_id', '')::uuid and c.studio_id = p_studio_id;

  insert into weave.events (studio_id, subject_type, subject_id, action, actor_id, payload)
  values (p_studio_id, 'booking', p_booking_id, 'started', p_actor_id,
    jsonb_build_object('client', v_client_name, 'submission', v_submission));

  if p_invoice is not null then
    perform weave.issue_booking_invoice(
      p_studio_id, p_booking_id, p_actor_id, p_invoice->>'description', p_invoice->>'currency',
      (p_invoice->>'total_minor')::bigint, (p_invoice->>'deposit_minor')::bigint, p_invoice->>'instructions'
    );

    v_receipt := p_invoice->'receipt';
    if jsonb_typeof(v_receipt) = 'object' then
      select id into strict v_invoice_id from weave.booking_invoices
      where studio_id = p_studio_id and booking_id = p_booking_id and voided_at is null;
      perform weave.record_booking_payment(
        p_studio_id, p_booking_id, p_actor_id, v_invoice_id, gen_random_uuid(),
        (v_receipt->>'amount_minor')::bigint, (v_receipt->>'received_on')::date, v_receipt->>'reference'
      );
    end if;
  end if;
  return true;
end;
$$;

create or replace function weave.issue_booking_invoice(
  p_studio_id uuid, p_booking_id uuid, p_actor_id uuid, p_description text,
  p_currency text, p_total_minor bigint, p_deposit_minor bigint, p_instructions text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_client_id uuid;
  v_client_name text;
  v_occasion text;
  v_line_count bigint;
  v_priced_count bigint;
  v_currency_count bigint;
  v_package_name text;
  v_package_lines jsonb;
  v_number bigint;
  v_invoice_id uuid;
  v_package_price numeric;
  v_package_currency text;
  v_active_count bigint;
  v_active_currency text;
  v_additional boolean;
  v_description text;
begin
  perform 1 from weave.studios where id = p_studio_id for update;
  select p.id, p.name
  into v_client_id, v_client_name
  from weave.bookings b
  left join weave.people p on p.id = b.client_id and p.studio_id = b.studio_id
  where b.id = p_booking_id and b.studio_id = p_studio_id and b.accepted_at is not null
  for update of b;
  if not found then
    raise exception using errcode = 'P0001', message = 'Invoice requires a confirmed booking.';
  end if;

  -- The first occasion word, as entered, when an invoice line needs one.
  select bo.occasion into v_occasion
  from weave.booking_occasions bo
  where bo.studio_id = p_studio_id and bo.booking_id = p_booking_id
    and bo.occasion is not null and length(btrim(bo.occasion)) between 1 and 500
  order by bo.position
  limit 1;

  -- A booking may carry more than one active invoice. The first follows
  -- the package price exactly, as it always has. Every later one is
  -- ADDITIONAL billing: work the client took beyond what was originally
  -- agreed, billed on the same booking in the booking's own currency,
  -- under its own description, with no package lines pretending otherwise.
  select count(*), (array_agg(currency order by number desc))[1]
  into v_active_count, v_active_currency
  from weave.booking_invoices
  where studio_id = p_studio_id and booking_id = p_booking_id and voided_at is null;
  v_additional := v_active_count > 0;

  if v_additional then
    v_description := btrim(coalesce(p_description, ''));
    if length(v_description) not between 1 and 500 then
      raise exception using errcode = 'P0001', message = 'Give the additional work a description.';
    end if;
    if p_currency is distinct from v_active_currency then
      raise exception using errcode = 'P0001', message = 'Additional billing uses the currency of the booking''s invoices.';
    end if;
    if p_total_minor is null or p_total_minor < 1 or p_total_minor > 99999999999 then
      raise exception using errcode = 'P0001', message = 'Enter a valid invoice total.';
    end if;
    if p_deposit_minor is not null and (p_deposit_minor < 1 or p_deposit_minor > p_total_minor) then
      raise exception using errcode = 'P0001', message = 'The deposit must be greater than zero and no more than the invoice total.';
    end if;
  end if;

  select count(*), count(unit_price_minor), count(distinct currency) filter (where unit_price_minor is not null),
    min(name), sum(unit_price_minor::numeric * quantity),
    min(currency) filter (where unit_price_minor is not null),
    coalesce(jsonb_agg(jsonb_build_object('name', name, 'quantity', quantity, 'unitMinor', unit_price_minor)
      order by position), '[]'::jsonb)
  into v_line_count, v_priced_count, v_currency_count, v_package_name, v_package_price,
    v_package_currency, v_package_lines
  from weave.booking_packages
  where studio_id = p_studio_id and booking_id = p_booking_id;

  if not v_additional and v_currency_count > 1 then
    raise exception using errcode = 'P0001', message = 'An invoice requires all priced packages to use the same currency.';
  end if;
  if not v_additional and v_package_price > 99999999999 then
    raise exception using errcode = 'P0001', message = 'The package total exceeds the invoice limit.';
  end if;
  if not v_additional and v_line_count > 0 and v_line_count = v_priced_count and v_package_price = 0 then
    raise exception using errcode = 'P0001', message = 'No payment is due for these packages.';
  end if;
  if not v_additional and v_priced_count > 0 and (
    v_package_currency is distinct from p_currency
      or (v_line_count = v_priced_count and v_package_price is distinct from p_total_minor)
      or (v_line_count > v_priced_count and p_total_minor < v_package_price)
  ) then
    raise exception using errcode = 'P0001', message = 'Invoice amount and currency must match the package price. Reload the booking.';
  end if;

  select coalesce(max(number), 0) + 1 into v_number
  from weave.booking_invoices where studio_id = p_studio_id;

  insert into weave.booking_invoices (
    studio_id, booking_id, number, client_id, client_name, description, currency, total_minor, deposit_minor, instructions, package_lines
  ) values (
    p_studio_id, p_booking_id, v_number, v_client_id, v_client_name,
    case when v_additional then v_description else coalesce(
      case when v_line_count > 1 then 'Booking packages' end,
      case when length(btrim(v_package_name)) between 1 and 500 then v_package_name end,
      case when length(btrim(v_occasion)) between 1 and 500 then v_occasion end,
      'Photography booking'
    ) end,
    p_currency, p_total_minor, p_deposit_minor, p_instructions, case when v_additional then '[]'::jsonb else v_package_lines end
  ) returning id into v_invoice_id;

  insert into weave.events (studio_id, subject_type, subject_id, action, actor_id, payload)
  values (p_studio_id, 'booking', p_booking_id, 'invoice_issued', p_actor_id,
    jsonb_build_object('invoice', v_invoice_id, 'number', v_number, 'additional', v_additional));
end;
$$;

-- The one word and one day are now rows. Keeping the columns as well would
-- leave two places for one fact to be changed in.
alter table weave.bookings drop column if exists occasion;
alter table weave.bookings drop column if exists occasion_on;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
