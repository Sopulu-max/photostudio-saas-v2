begin;

-- Each of these library products represents one delivered photograph. A
-- contact sheet, a print, and a video have their own units of delivery.
create or replace function weave.booking_photo_units(
  p_studio_id uuid, p_booking_id uuid, p_automatic_only boolean
)
returns numeric language sql stable set search_path = '' as $$
  select nullif(sum(e.count::numeric * line.quantity), 0)
  from weave.booking_packages line
  join weave.packages p on p.id = line.package_id and p.studio_id = line.studio_id
  join weave.package_elements e on e.studio_id = line.studio_id and e.package_id = p.id
  left join weave.deliverables d on d.id = e.deliverable_id and d.studio_id = e.studio_id
  where line.studio_id = p_studio_id and line.booking_id = p_booking_id
    and (not p_automatic_only or p.gallery_on_acceptance)
    and e.mode = 'promised'
    and (e.type = 'picture' or (
      e.type = 'deliverable' and d.kind = 'digital' and d.library_key in ('edited-image', 'retouched-portrait')
    ));
$$;

revoke all on function weave.booking_photo_units(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function weave.booking_photo_units(uuid, uuid, boolean) to service_role;

create or replace function weave.booking_promised_pictures(p_studio_id uuid, p_booking_id uuid)
returns numeric language sql stable set search_path = '' as $$
  select weave.booking_photo_units(p_studio_id, p_booking_id, false);
$$;

create or replace function weave.booking_gallery_plan(p_studio_id uuid, p_booking_id uuid)
returns table (create_gallery boolean, package_id uuid, pictures_promised numeric)
language sql stable set search_path = '' as $$
  with selected as (
    select p.id, line.position, p.gallery_on_acceptance
    from weave.booking_packages line
    join weave.packages p on p.id = line.package_id and p.studio_id = line.studio_id
    where line.studio_id = p_studio_id and line.booking_id = p_booking_id
  ), gallery_lines as (
    select id, position from selected where gallery_on_acceptance
  )
  select
    not exists (select 1 from selected) or exists (select 1 from gallery_lines),
    (select id from gallery_lines order by position limit 1),
    weave.booking_photo_units(p_studio_id, p_booking_id, true);
$$;

notify pgrst, 'reload schema';
commit;
