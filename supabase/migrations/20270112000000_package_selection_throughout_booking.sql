begin;

do $$
begin
  if not exists (select 1 from information_schema.columns
    where table_schema = 'weave' and table_name = 'booking_forms' and column_name = 'ask_packages') then
    alter table weave.booking_forms add column ask_packages boolean not null default false;
    -- Keep the usual staff entry point while leaving published forms as configured.
    update weave.booking_forms set ask_packages = true where is_standard and published_at is null;
  end if;
end;
$$;
comment on column weave.booking_forms.ask_packages is
  'Shows the optional catalogue picker in the form. Public visitors can select published packages only.';

-- A new Standard form carries the same staff fields as the existing Standard
-- forms. Other new forms opt into the Packages field in the editor.
create or replace function weave.add_standard_booking_form() returns trigger
language plpgsql set search_path = ''
as $$
begin
  insert into weave.booking_forms (studio_id, title, ask_date, ask_packages, is_standard)
  values (new.id, 'Standard booking form', false, true, true)
  on conflict (studio_id) where is_standard do nothing;
  return new;
end;
$$;

-- Callers own the booking row lock (or have just inserted the booking).
-- Changing a quantity keeps the original price and name for that line.
create or replace function weave.replace_booking_package_selection(
  p_studio_id uuid, p_booking_id uuid, p_packages jsonb, p_remove_detached integer[], p_public boolean
) returns boolean language plpgsql set search_path = '' as $$
declare
  v_matches integer;
  v_position integer;
  v_removed integer;
  v_updated integer;
  v_inserted integer;
begin
  if p_packages is null or jsonb_typeof(p_packages) <> 'array' or exists (
    select 1 from jsonb_to_recordset(p_packages) as item(package_id uuid, quantity integer)
    group by item.package_id
    having item.package_id is null or count(*) <> 1 or min(item.quantity) is null or min(item.quantity) < 1
  ) then
    raise exception 'Invalid package quantities.';
  end if;

  perform p.id from weave.packages p
  join jsonb_to_recordset(p_packages) as item(package_id uuid) on item.package_id = p.id
  where p.studio_id = p_studio_id and (not p_public or p.published_at is not null)
  order by p.id for share of p;
  get diagnostics v_matches = row_count;
  if v_matches <> jsonb_array_length(p_packages) then
    raise exception 'A selected package is unavailable.';
  end if;

  delete from weave.booking_packages line
  where line.studio_id = p_studio_id and line.booking_id = p_booking_id and (
    (line.package_id is null and line.position = any(p_remove_detached))
    or (line.package_id is not null and not exists (
      select 1 from jsonb_to_recordset(p_packages) as item(package_id uuid) where item.package_id = line.package_id
    ))
  );
  get diagnostics v_removed = row_count;

  update weave.booking_packages line set quantity = item.quantity
  from jsonb_to_recordset(p_packages) as item(package_id uuid, quantity integer)
  where line.studio_id = p_studio_id and line.booking_id = p_booking_id
    and line.package_id = item.package_id and line.quantity <> item.quantity;
  get diagnostics v_updated = row_count;

  select coalesce(max(position), 0) into v_position from weave.booking_packages
  where studio_id = p_studio_id and booking_id = p_booking_id;
  insert into weave.booking_packages (studio_id, booking_id, package_id, position, quantity, name, unit_price_minor, currency)
  select p_studio_id, p_booking_id, p.id, v_position + row_number() over (order by item.ordinality),
    item.quantity, p.name, p.price, upper(btrim(p.currency))
  from rows from (jsonb_to_recordset(p_packages) as (package_id uuid, quantity integer))
    with ordinality as item(package_id, quantity, ordinality)
  join weave.packages p on p.id = item.package_id and p.studio_id = p_studio_id
  where not exists (
    select 1 from weave.booking_packages line
    where line.studio_id = p_studio_id and line.booking_id = p_booking_id and line.package_id = p.id
  );
  get diagnostics v_inserted = row_count;

  if weave.booking_promised_pictures(p_studio_id, p_booking_id) > 100000 then
    raise exception 'The selected quantities exceed the gallery limit of 100,000 images.';
  end if;
  return v_removed + v_updated + v_inserted > 0;
end;
$$;

create or replace function weave.save_booking_package_selection(
  p_studio_id uuid, p_actor_id uuid, p_booking_id uuid, p_revision timestamptz, p_packages jsonb, p_remove_detached integer[]
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_booking weave.bookings;
  v_changed boolean;
begin
  perform 1 from weave.studios where id = p_studio_id for update;
  perform 1 from weave.people
  where id = p_actor_id and studio_id = p_studio_id and joined_at is not null and left_at is null;
  if not found then raise exception 'Sign in to change booking packages.'; end if;

  select * into v_booking from weave.bookings
  where id = p_booking_id and studio_id = p_studio_id and declined_at is null
    and (accepted_at is not null or requested_at is not null)
  for update;
  if not found then raise exception 'Booking packages are unavailable.'; end if;
  if v_booking.updated_at is distinct from p_revision then
    raise exception 'The booking changed. Reload it before saving packages.';
  end if;
  if exists (select 1 from weave.booking_invoices
    where studio_id = p_studio_id and booking_id = p_booking_id and voided_at is null) then
    raise exception 'An active invoice covers this booking. Void it before changing packages.';
  end if;

  v_changed := weave.replace_booking_package_selection(p_studio_id, p_booking_id, p_packages, p_remove_detached, false);
  if v_changed then
    update weave.bookings set updated_at = now() where id = p_booking_id and studio_id = p_studio_id;
    insert into weave.events (studio_id, subject_type, subject_id, action, actor_id, payload)
    values (p_studio_id, 'booking', p_booking_id, 'packages_changed', p_actor_id, '{}'::jsonb);
  end if;
  return v_changed;
end;
$$;

create or replace function weave.accept_booking_request_with_packages(
  p_studio_id uuid, p_actor_id uuid, p_booking_id uuid, p_client_id uuid, p_reply text,
  p_revision timestamptz, p_packages jsonb, p_remove_detached integer[]
) returns text language plpgsql set search_path = '' as $$
begin
  perform weave.save_booking_package_selection(p_studio_id, p_actor_id, p_booking_id, p_revision, p_packages, p_remove_detached);
  return weave.accept_booking_request_with_client(p_studio_id, p_actor_id, p_booking_id, p_client_id, p_reply);
end;
$$;

create or replace function weave.submit_booking_form_with_packages(
  p_token uuid, p_revision timestamptz, p_name text, p_email text,
  p_details text, p_date date, p_answers jsonb, p_packages jsonb
) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_form weave.booking_forms;
  v_token text;
  v_booking_id uuid;
begin
  select * into v_form from weave.booking_forms
  where public_token = p_token and published_at is not null and updated_at = p_revision for share;
  if not found then raise exception 'Booking form unavailable or changed'; end if;
  if not v_form.ask_packages then raise exception 'This form does not accept package selections.'; end if;

  v_token := weave.submit_studio_booking_form(p_token, p_revision, p_name, p_email, p_details, p_date, p_answers);
  select id into strict v_booking_id from weave.bookings
  where studio_id = v_form.studio_id and request_token = v_token;
  perform weave.replace_booking_package_selection(v_form.studio_id, v_booking_id, p_packages, '{}'::integer[], true);

  update weave.bookings set form_submission = form_submission || jsonb_build_object('requestedPackages', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', name, 'unitMinor', unit_price_minor, 'currency', currency, 'quantity', quantity
    ) order by position), '[]'::jsonb)
    from weave.booking_packages where studio_id = v_form.studio_id and booking_id = v_booking_id
  ))
  where studio_id = v_form.studio_id and id = v_booking_id;
  return v_token;
end;
$$;

revoke all on function weave.replace_booking_package_selection(uuid, uuid, jsonb, integer[], boolean) from public, anon, authenticated, service_role;
revoke all on function weave.save_booking_package_selection(uuid, uuid, uuid, timestamptz, jsonb, integer[]) from public, anon, authenticated;
revoke all on function weave.accept_booking_request_with_packages(uuid, uuid, uuid, uuid, text, timestamptz, jsonb, integer[]) from public, anon, authenticated;
revoke all on function weave.submit_booking_form_with_packages(uuid, timestamptz, text, text, text, date, jsonb, jsonb) from public, anon, authenticated;
grant execute on function weave.save_booking_package_selection(uuid, uuid, uuid, timestamptz, jsonb, integer[]) to service_role;
grant execute on function weave.accept_booking_request_with_packages(uuid, uuid, uuid, uuid, text, timestamptz, jsonb, integer[]) to service_role;
grant execute on function weave.submit_booking_form_with_packages(uuid, timestamptz, text, text, text, date, jsonb, jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
