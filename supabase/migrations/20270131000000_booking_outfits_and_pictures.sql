begin;

-- How much of the day was agreed: outfits, and pictures.
--
-- Two counts a studio states when a booking is taken, beside the date and
-- the occasions — not derived from anything, and never a promise the
-- gallery has to meet. `outfits` is how many outfits are planned;
-- `pictures_total` is the total number of pictures agreed for the booking.
-- Both whole and non-negative; null is "not recorded", which is the
-- ordinary state for a booking written down before the detail was settled.
-- Either may be emptied again on the booking — a count that turns out to
-- be wrong is worse than no count.

alter table weave.bookings
  add column if not exists outfits integer check (outfits is null or outfits >= 0),
  add column if not exists pictures_total integer check (pictures_total is null or pictures_total >= 0);

comment on column weave.bookings.outfits is
  'The number of outfits agreed for this booking, as stated at intake.
   Null until recorded; never derived from a package.';
comment on column weave.bookings.pictures_total is
  'The total number of pictures agreed for this booking, as stated at
   intake. Null until recorded; distinct from a gallery''s promised count,
   which comes from the package.';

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
    id, studio_id, client_id, wants, package_id, scheduled_for, at, turn, accepted_at, delivery_date, outfits, pictures_total
  ) values (
    p_booking_id, p_studio_id, v_client_id, v_input.wants, v_input.package_id,
    v_input.scheduled_for, v_input.at,
    case when v_input.scheduled_for is null then 'us' else 'scheduled' end, now(), nullif(p_booking->>'delivery_date', '')::date,
    nullif(p_booking->>'outfits', '')::integer, nullif(p_booking->>'pictures_total', '')::integer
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

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
