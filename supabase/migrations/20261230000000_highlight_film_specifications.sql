begin;

-- The catalog states what the studio offers. The package records the
-- combination it includes, so a later catalog edit cannot change that choice.
alter table weave.deliverables add column highlight_film jsonb
  check (highlight_film is null or (
    category is not distinct from 'video' and kind = 'digital'
    and jsonb_typeof(highlight_film) = 'object'
  ));

alter table weave.package_elements add column film_configuration jsonb
  check (film_configuration is null or (
    type = 'deliverable' and jsonb_typeof(film_configuration) = 'object'
  ));

-- The library key identifies copies of this starter. Preserve the studio's
-- other fields and every package promise already written.
update weave.deliverables
set highlight_film = '{"runtime":{"minSeconds":120,"maxSeconds":180},"exports":{"landscape":"included","vertical":"optional"},"usb":false}',
    description = case
      when description = 'One edited highlight film up to three minutes long, delivered as an MP4.'
      then 'An edited film featuring highlights from the occasion.'
      else description
    end
where library_key = 'highlight-film' and category = 'video' and kind = 'digital';

create unique index package_film_configuration_once
  on weave.package_elements (studio_id, package_id, deliverable_id, film_configuration)
  where film_configuration is not null;

-- Adding the same configuration increments the promised film count atomically.
create function weave.add_package_film(
  p_studio_id uuid, p_package_id uuid, p_deliverable_id uuid, p_configuration jsonb
) returns uuid language sql set search_path = '' as $$
  insert into weave.package_elements as elements (
    studio_id, package_id, type, mode, deliverable_id, count, film_configuration, position
  )
  select p_studio_id, p_package_id, 'deliverable', 'promised', p_deliverable_id, 1, p_configuration,
    (select count(*)::integer from weave.package_elements
     where studio_id = p_studio_id and package_id = p_package_id)
  from weave.packages p
  join weave.deliverables d on d.studio_id = p.studio_id and d.id = p_deliverable_id
  where p.studio_id = p_studio_id and p.id = p_package_id
    and d.highlight_film is not null and p_configuration is not null
  on conflict (studio_id, package_id, deliverable_id, film_configuration)
    where film_configuration is not null do update
    set count = elements.count + 1
  returning elements.id;
$$;

revoke all on function weave.add_package_film(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function weave.add_package_film(uuid, uuid, uuid, jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
