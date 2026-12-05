begin;

-- The primary dimensions still describe the default product. Additional
-- sizes belong to the same deliverable, apart from how any price list sells it.
alter table weave.deliverables
  add column if not exists additional_sizes jsonb not null default '[]'::jsonb
  check (jsonb_typeof(additional_sizes) = 'array' and (
    additional_sizes = '[]'::jsonb or
    (kind = 'physical' and width_mm is not null and height_mm is not null)
  ));

-- Packages record the dimensions promised at the time of selection.
alter table weave.package_elements
  add column if not exists size_width_mm integer check (size_width_mm is null or size_width_mm > 0),
  add column if not exists size_height_mm integer check (
    (size_width_mm is null and size_height_mm is null) or
    (type = 'deliverable' and size_width_mm is not null and size_height_mm is not null and size_height_mm > 0)
  );

update weave.package_elements e
set size_width_mm = d.width_mm, size_height_mm = d.height_mm
from weave.deliverables d
where e.type = 'deliverable' and e.size_width_mm is null
  and d.id = e.deliverable_id and d.studio_id = e.studio_id
  and d.kind = 'physical' and d.width_mm is not null and d.height_mm is not null;

create or replace function weave.add_package_deliverable_size(
  p_studio_id uuid, p_package_id uuid, p_deliverable_id uuid, p_width_mm integer, p_height_mm integer
) returns uuid language plpgsql set search_path = '' as $$
declare
  element_id uuid;
begin
  -- Serialize additions to the same package so identical sizes share a count.
  perform 1 from weave.packages
  where id = p_package_id and studio_id = p_studio_id for update;
  if not found then return null; end if;

  perform 1 from weave.deliverables d
  where d.id = p_deliverable_id and d.studio_id = p_studio_id and d.kind = 'physical'
    and p_width_mm > 0 and p_height_mm > 0
    and ((d.width_mm = p_width_mm and d.height_mm = p_height_mm) or
      d.additional_sizes @> jsonb_build_array(jsonb_build_object('widthMm', p_width_mm, 'heightMm', p_height_mm)))
  for share;
  if not found then return null; end if;

  select e.id into element_id from weave.package_elements e
  where e.studio_id = p_studio_id and e.package_id = p_package_id
    and e.type = 'deliverable' and e.mode = 'promised' and e.deliverable_id = p_deliverable_id
    and e.size_width_mm = p_width_mm and e.size_height_mm = p_height_mm
  order by e.position, e.created_at, e.id limit 1 for update;

  if element_id is not null then
    update weave.package_elements set count = count + 1
    where id = element_id and studio_id = p_studio_id;
  else
    insert into weave.package_elements (
      studio_id, package_id, type, mode, deliverable_id, count, size_width_mm, size_height_mm, position
    ) values (
      p_studio_id, p_package_id, 'deliverable', 'promised', p_deliverable_id, 1, p_width_mm, p_height_mm,
      (select count(*)::integer from weave.package_elements where studio_id = p_studio_id and package_id = p_package_id)
    ) returning id into element_id;
  end if;

  return element_id;
end;
$$;

revoke all on function weave.add_package_deliverable_size(uuid, uuid, uuid, integer, integer) from public, anon, authenticated;
grant execute on function weave.add_package_deliverable_size(uuid, uuid, uuid, integer, integer) to service_role;
notify pgrst, 'reload schema';
commit;
