begin;

-- Both previously included and optional exports become choices of format.
update weave.deliverables
set highlight_film = jsonb_build_object(
  'runtime', highlight_film->'runtime',
  'formats', to_jsonb(array_remove(array[
    case when highlight_film->'exports'->>'landscape' in ('included', 'optional') then 'landscape' end,
    case when highlight_film->'exports'->>'vertical' in ('included', 'optional') then 'vertical' end
  ], null))
)
where highlight_film ? 'exports' and not highlight_film ? 'formats';

-- A single existing export carries over exactly. An older promise of multiple
-- exports or physical media keeps its recorded terms.
update weave.package_elements
set film_configuration = jsonb_build_object(
  'runtime', film_configuration->'runtime',
  'format', film_configuration->'exports'->0
)
where film_configuration ? 'exports'
  and jsonb_array_length(film_configuration->'exports') = 1
  and film_configuration->>'usb' is distinct from 'true';

commit;
