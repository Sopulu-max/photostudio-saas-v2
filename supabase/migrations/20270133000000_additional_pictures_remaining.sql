begin;

-- Additional-picture invoices carry the excess they bill.
--
-- `additional_pictures` is the count derived when an additional invoice was
-- issued: distinct submitted-selection pictures beyond the booking's agreed
-- total, minus pictures already billed by earlier active additional
-- invoices. It is null on the original invoice and on historical additional
-- invoices issued before this column existed.
--
-- The selected count unions both submitted-selection systems: gallery
-- selection collections, and Client Hub requests whose purpose is
-- 'selection' with a submitted member. Ordinary collections, favourites and
-- non-selection hub purposes never count.

alter table weave.booking_invoices
  add column if not exists additional_pictures integer
    check (additional_pictures is null or additional_pictures >= 1);

comment on column weave.booking_invoices.additional_pictures is
  'For an additional invoice, how many submitted-selection pictures beyond
   the booking''s agreed total this invoice bills. Null on the original
   invoice and on pre-existing additional invoices whose generated
   description carried no machine-readable count.';

-- Invoices issued by the first version of this rule already state their
-- count in their generated description; recover it rather than leaving the
-- same excess billable again.
update weave.booking_invoices
set additional_pictures = (regexp_match(description, '^([0-9]+) additional pictures? beyond the agreed total$'))[1]::integer
where additional_pictures is null
  and description ~ '^[0-9]+ additional pictures? beyond the agreed total$';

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
  v_pictures_total integer;
  v_selected_pictures bigint;
  v_billed_pictures bigint;
  v_extra_pictures bigint;
begin
  perform 1 from weave.studios where id = p_studio_id for update;
  select p.id, p.name, b.pictures_total
  into v_client_id, v_client_name, v_pictures_total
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
  -- the package price exactly, as it always has. Every later one bills
  -- additional pictures on the same booking, in its own currency.
  select count(*), (array_agg(currency order by number desc))[1]
  into v_active_count, v_active_currency
  from weave.booking_invoices
  where studio_id = p_studio_id and booking_id = p_booking_id and voided_at is null;
  v_additional := v_active_count > 0;

  if v_additional then
    if v_pictures_total is null then
      raise exception using errcode = 'P0001', message = 'Record the total number of pictures agreed for this booking before billing additional pictures.';
    end if;

    with submitted_files as (
      select item.file_id
      from weave.gallery_collection_files item
      join weave.gallery_collections collection
        on collection.id = item.collection_id
        and collection.gallery_id = item.gallery_id
        and collection.studio_id = item.studio_id
      join weave.galleries gallery
        on gallery.id = collection.gallery_id
        and gallery.studio_id = collection.studio_id
      join weave.files file
        on file.id = item.file_id
        and file.studio_id = item.studio_id
      where item.studio_id = p_studio_id
        and gallery.booking_id = p_booking_id
        and collection.kind = 'selection'
        and collection.submitted_at is not null
        and file.mime_type like 'image/%'

      union

      select selection.file_id
      from weave.gallery_hub_selections selection
      join weave.gallery_hub_members member
        on member.id = selection.member_id
        and member.studio_id = selection.studio_id
        and member.submitted_at is not null
      join weave.gallery_hub_requests request
        on request.id = selection.request_id
        and request.studio_id = selection.studio_id
        and request.purpose = 'selection'
      join weave.galleries gallery
        on gallery.id = request.gallery_id
        and gallery.studio_id = request.studio_id
      join weave.files file
        on file.id = selection.file_id
        and file.studio_id = selection.studio_id
      where selection.studio_id = p_studio_id
        and gallery.booking_id = p_booking_id
        and file.mime_type like 'image/%'
    )
    select count(*) into v_selected_pictures from submitted_files;

    select coalesce(sum(additional_pictures), 0)
    into v_billed_pictures
    from weave.booking_invoices
    where studio_id = p_studio_id
      and booking_id = p_booking_id
      and voided_at is null
      and additional_pictures is not null;

    v_extra_pictures := greatest(v_selected_pictures - v_pictures_total - v_billed_pictures, 0);
    if v_extra_pictures < 1 then
      raise exception using errcode = 'P0001', message = 'Additional billing requires a submitted selection with more pictures than the total agreed for this booking.';
    end if;

    v_description := case
      when v_extra_pictures = 1 then '1 additional picture beyond the agreed total'
      else v_extra_pictures::text || ' additional pictures beyond the agreed total'
    end;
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
    studio_id, booking_id, number, client_id, client_name, description, currency, total_minor, deposit_minor, instructions, package_lines, additional_pictures
  ) values (
    p_studio_id, p_booking_id, v_number, v_client_id, v_client_name,
    case when v_additional then v_description else coalesce(
      case when v_line_count > 1 then 'Booking packages' end,
      case when length(btrim(v_package_name)) between 1 and 500 then v_package_name end,
      case when length(btrim(v_occasion)) between 1 and 500 then v_occasion end,
      'Photography booking'
    ) end,
    p_currency, p_total_minor, p_deposit_minor, p_instructions,
    case when v_additional then '[]'::jsonb else v_package_lines end,
    case when v_additional then v_extra_pictures::integer end
  ) returning id into v_invoice_id;

  insert into weave.events (studio_id, subject_type, subject_id, action, actor_id, payload)
  values (p_studio_id, 'booking', p_booking_id, 'invoice_issued', p_actor_id,
    jsonb_build_object(
      'invoice', v_invoice_id, 'number', v_number, 'additional', v_additional,
      'extra_pictures', case when v_additional then v_extra_pictures end
    ));
end;
$$;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
