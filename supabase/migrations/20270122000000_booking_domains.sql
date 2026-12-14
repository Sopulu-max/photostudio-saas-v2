begin;

-- Bookings work to the business configuration.
--
-- A booking form may declare the domain(s) it exists for (form_domains,
-- plus at most one service category). Every booking born from that form --
-- staff intake or public submission alike -- is classified by that binding,
-- snapshotted onto the booking (booking_domains + service_category_id) at
-- creation, in the same transaction. The studio may override at intake and
-- correct later on the booking; the form's client never chooses a domain.
--
-- Classification is optional end to end: an unbound form and no explicit
-- choice still produce a perfectly ordinary booking, and a studio with no
-- domains configured sees no change anywhere. Deactivating a domain hides
-- it from pickers; classifications already on bookings stand as history.

create table if not exists weave.form_domains (
  studio_id uuid not null references weave.studios(id) on delete cascade,
  form_id   uuid not null references weave.booking_forms(id) on delete cascade,
  domain_id uuid not null references weave.business_domains(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (form_id, domain_id)
);
create index if not exists form_domains_studio
  on weave.form_domains (studio_id, domain_id);

alter table weave.booking_forms
  add column if not exists service_category_id uuid
    references weave.service_categories(id) on delete set null;

create table if not exists weave.booking_domains (
  studio_id  uuid not null references weave.studios(id) on delete cascade,
  booking_id uuid not null references weave.bookings(id) on delete cascade,
  domain_id  uuid not null references weave.business_domains(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (booking_id, domain_id)
);
create index if not exists booking_domains_studio
  on weave.booking_domains (studio_id, domain_id);

alter table weave.bookings
  add column if not exists service_category_id uuid
    references weave.service_categories(id) on delete set null;

alter table weave.form_domains enable row level security;
alter table weave.booking_domains enable row level security;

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

  select * into v_input from jsonb_to_record(p_booking) as details(
    client_id uuid, client_name text, client_email text, client_phone text, wants text, package_id uuid, packages jsonb,
    occasion text, occasion_on date, scheduled_for date, at time, crew jsonb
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
    id, studio_id, client_id, wants, package_id, occasion, occasion_on, scheduled_for, at, turn, accepted_at
  ) values (
    p_booking_id, p_studio_id, v_client_id, v_input.wants, v_input.package_id, v_input.occasion,
    v_input.occasion_on, v_input.scheduled_for, v_input.at,
    case when v_input.scheduled_for is null then 'us' else 'scheduled' end, now()
  );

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
  from weave.business_domains d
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

create or replace function weave.submit_studio_booking_form(
  p_token uuid, p_revision timestamptz, p_name text, p_email text,
  p_details text, p_date date, p_answers jsonb
) returns text language plpgsql set search_path = '' as $$
declare
  v_form weave.booking_forms;
  v_booking uuid;
  v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  select * into v_form from weave.booking_forms
    where public_token = p_token and published_at is not null and updated_at = p_revision
    for share;
  if not found then raise exception 'Booking form unavailable or changed'; end if;

  insert into weave.bookings(
    studio_id, requester_name, requester_email, wants, asked_for, turn, requested_at,
    request_token, request_form_id, form_submission
  ) values (
    v_form.studio_id, p_name, nullif(btrim(p_email), ''), case when v_form.ask_details then p_details end,
    case when v_form.ask_date then p_date end, 'us', now(), v_token, v_form.id,
    jsonb_build_object('title', v_form.title, 'answers', p_answers)
  ) returning id into v_booking;
  -- The form's own domain binding classifies the request at birth. The
  -- client never chooses a domain; the studio's form design already said
  -- what the form is for. Copied onto the booking here, so later edits to
  -- the form never rewrite this request.
  insert into weave.booking_domains (studio_id, booking_id, domain_id)
  select studio_id, v_booking, domain_id from weave.form_domains where form_id = v_form.id;

  if v_form.service_category_id is not null then
    insert into weave.booking_domains (studio_id, booking_id, domain_id)
    select v_form.studio_id, v_booking, c.domain_id from weave.service_categories c
    where c.id = v_form.service_category_id
    on conflict (booking_id, domain_id) do nothing;
    update weave.bookings set service_category_id = v_form.service_category_id where id = v_booking;
  end if;

  insert into weave.events(studio_id, subject_type, subject_id, action, payload)
    values (v_form.studio_id, 'booking', v_booking, 'requested',
      jsonb_build_object('form_id', v_form.id, 'form_title', v_form.title));
  return v_token;
end;
$$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
