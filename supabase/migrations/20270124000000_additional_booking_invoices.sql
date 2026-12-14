begin;

-- Bill a booking again, on the same booking.
--
-- Clients regularly take more than the original agreement once they see
-- the work -- more pictures, more prints, another product. Until now the
-- second invoice was refused outright ('already has an active invoice'),
-- leaving void-and-reissue as the only path, which rewrites history and is
-- impossible once anything has been paid.
--
-- The first active invoice keeps its rules exactly: package-priced,
-- snapshot lines, derived description. An invoice issued while one is
-- already active is additional billing -- its own description of the extra
-- work, its own amount, the booking's own currency, no package lines.
-- Derived from the invoices themselves; no flag column to rot.

-- The partial unique index that enforced one active invoice per booking is
-- the old assumption in constraint form; it goes with the RPC check.
drop index if exists weave.booking_invoices_one_active;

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
  select p.id, p.name, b.occasion
  into v_client_id, v_client_name, v_occasion
  from weave.bookings b
  left join weave.people p on p.id = b.client_id and p.studio_id = b.studio_id
  where b.id = p_booking_id and b.studio_id = p_studio_id and b.accepted_at is not null
  for update of b;
  if not found then
    raise exception using errcode = 'P0001', message = 'Invoice requires a confirmed booking.';
  end if;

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

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
