begin;

-- An offer may have another delivery method, even when it includes images.
alter table weave.packages
  add column if not exists gallery_on_acceptance boolean not null default true;

create or replace function weave.booking_gallery_plan(p_studio_id uuid, p_booking_id uuid)
returns table (create_gallery boolean, package_id uuid, pictures_promised numeric)
language sql stable set search_path = '' as $$
  with selected as (
    select p.id, line.quantity, line.position, p.gallery_on_acceptance
    from weave.booking_packages line
    join weave.packages p on p.id = line.package_id and p.studio_id = line.studio_id
    where line.studio_id = p_studio_id and line.booking_id = p_booking_id
  ), gallery_lines as (
    select id, quantity, position from selected where gallery_on_acceptance
  )
  select
    not exists (select 1 from selected) or exists (select 1 from gallery_lines),
    (select id from gallery_lines order by position limit 1),
    (select nullif(sum(e.count::numeric * line.quantity), 0)
      from gallery_lines line
      join weave.package_elements e on e.package_id = line.id and e.studio_id = p_studio_id
      where e.mode = 'promised' and e.type = 'picture');
$$;

revoke all on function weave.booking_gallery_plan(uuid, uuid) from public, anon, authenticated;
grant execute on function weave.booking_gallery_plan(uuid, uuid) to service_role;
notify pgrst, 'reload schema';
commit;
