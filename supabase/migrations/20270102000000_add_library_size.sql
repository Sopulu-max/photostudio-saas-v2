begin;

-- Adding another preset to an existing library copy leaves its default size
-- and the rest of the studio's product details as they were.
create or replace function weave.add_library_deliverable_size(
  p_studio_id uuid, p_deliverable_id uuid, p_width_mm integer, p_height_mm integer
) returns uuid language sql set search_path = '' as $$
  update weave.deliverables d set
    width_mm = case when d.width_mm is null or d.height_mm is null then p_width_mm else d.width_mm end,
    height_mm = case when d.width_mm is null or d.height_mm is null then p_height_mm else d.height_mm end,
    additional_sizes = case
      when d.width_mm is null or d.height_mm is null or (d.width_mm = p_width_mm and d.height_mm = p_height_mm)
        or d.additional_sizes @> jsonb_build_array(jsonb_build_object('widthMm', p_width_mm, 'heightMm', p_height_mm))
      then d.additional_sizes
      else d.additional_sizes || jsonb_build_array(jsonb_build_object('widthMm', p_width_mm, 'heightMm', p_height_mm))
    end
  where d.studio_id = p_studio_id and d.id = p_deliverable_id and d.kind = 'physical'
    and d.library_key is not null and p_width_mm > 0 and p_height_mm > 0
  returning d.id;
$$;

revoke all on function weave.add_library_deliverable_size(uuid, uuid, integer, integer) from public, anon, authenticated;
grant execute on function weave.add_library_deliverable_size(uuid, uuid, integer, integer) to service_role;
notify pgrst, 'reload schema';
commit;
