-- A PACKAGE IS THE GALLERY.
--
-- The claim was already written down, in the migration that made packages out
-- of elements: "it reads like a gallery because it IS one, before anything is
-- in it. The client buys the empty shape; later the same shape arrives full."
-- The code did not do that. `galleryForAcceptedJob` copied ONE INTEGER —
-- how many pictures — into the new gallery, and the gallery was then born out
-- of a SEPARATE thing, a gallery template, with its own sections and its own
-- appearance. The squares a studio laid out in the designer and the squares a
-- client later opened were two different sets of squares that happened to
-- agree on a number.
--
-- That is a package DESCRIBING a gallery. This migration makes it be one: the
-- package carries the gallery's own shape, and acceptance INHERITS that shape
-- rather than counting it.
--
-- ---------------------------------------------------------------------------
-- 1. A PROMISED PICTURE IS A SLOT, NOT A CATALOGUE ITEM.
--
-- `20261210000000_a_package_promises_deliverables` converted promised
-- pictures into `deliverable` rows pointing at the studio's catalogue, on the
-- grounds that "picture, video and print as promises were three spellings of
-- it". For a print that is right — an 8x10 framed is an object with a size, a
-- material and a price, which a studio names once and reuses.
--
-- For an image it is wrong, and wrong in a way that showed: before a studio
-- could promise forty photographs it had to go to another page and invent a
-- catalogue row called "Edited image softcopy". It was being asked to define
-- the universal. Every studio delivers images and films; that is what a
-- gallery IS MADE OF, the way a page is made of paragraphs.
--
-- The tell was already in the schema. `deliverables.fills_gallery` exists
-- only to mark the catalogue rows that are not really products — the ones
-- that behave like gallery slots. A flag that says "this row is in the wrong
-- table" is the table admitting it.
--
-- NO DDL IS NEEDED FOR THIS. `package_elements_promised_counts` already
-- requires a count on a promised picture, and `package_elements_shown_has_media`
-- already requires media only on a SHOWN one. The database was built for
-- promised slots all along; a lookup table in TypeScript was what forbade
-- them. So this is a data conversion and nothing more.
--
-- 2. THE GALLERY'S APPEARANCE MOVES ONTO THE PACKAGE, and the pointer at a
-- gallery template goes with it. A template holds a theme, a font, a grid, a
-- cover style and a list of sections, kept off a finished gallery so the next
-- one can be made in the same shape — which is a fine thing for a gallery a
-- studio makes BY HAND. It is not how a package should work: a package IS the
-- gallery, so it carries that shape itself rather than pointing somewhere
-- else for it. `packages.gallery_template_id` was null on every package
-- because no interface ever set it, so no package has ever opened a gallery
-- in a saved shape. The pointer goes; the templates stay for the hand-made
-- case, and `saveGalleryAsTemplate` keeps working.
--
-- NOTE: as first applied, this file also dropped the two template tables.
-- `20261228000001` puts them back and says why. Both were empty, so the round
-- trip cost nothing.
--
-- 3. WHAT THIS TOUCHES, followed and reported before cutting:
--   weave.gallery_templates          dropped (0 rows)
--   weave.gallery_template_sections  dropped (0 rows)
--   packages.gallery_template_id     dropped (null everywhere, nothing writes)
--   packages.pictures_promised       NOT dropped. Expand, deploy, contract:
--                                    the storefront list still reads it until
--                                    this deploy lands. Contracted separately.
--   deliverables.fills_gallery       NOT dropped, same reason. After this it
--                                    is false on every row and read by nothing.
--   booking_promised_pictures()      rewritten to count promised picture
--                                    elements instead of joining deliverables.
--   galleries.*                      unchanged in shape. Only what SEEDS them
--                                    changes, in src/weave/galleries/seeding.ts.
--   booking_packages                 unaffected (0 rows, and the join it needs
--                                    is the same join).

-- ---------------------------------------------------------------------------
-- A package carries the shape of the gallery it makes.
--
-- The same six facts a template held, with the same defaults a gallery has
-- always had when nothing was chosen, so a package written before today makes
-- exactly the gallery it made yesterday.
alter table weave.packages
  add column if not exists gallery_theme text not null default 'paper',
  add column if not exists gallery_font  text not null default 'modern',
  add column if not exists gallery_grid  text not null default 'story',
  add column if not exists cover_style   text not null default 'single',
  add column if not exists may_download  boolean not null default true,
  add column if not exists price_list_id uuid
    references weave.price_lists(id) on delete set null;

comment on column weave.packages.gallery_theme is
  'The gallery this package makes is born in this shape. A package IS the '
  'gallery: these are not a preview of one, they are the thing itself, '
  'inherited at acceptance.';

-- ---------------------------------------------------------------------------
-- The conversion: a promised catalogue row that filled the gallery WAS a
-- picture slot wearing a deliverable's clothes. Put it back.
--
-- Universal, not forward-only: every studio's rows, not just the ones written
-- after this deploys. A package that promised "7 × Edited image softcopy"
-- promises seven picture slots afterwards, which is the same promise said in
-- the system's own words.
update weave.package_elements e
   set type = 'picture', deliverable_id = null
  from weave.deliverables d
 where d.id = e.deliverable_id
   and d.studio_id = e.studio_id
   and e.mode = 'promised'
   and e.type = 'deliverable'
   and d.fills_gallery;

-- Nothing points at them now, so the rows that were only ever a way of
-- spelling "a photograph" go. The catalogue keeps what a studio actually had
-- to decide: the prints, the frames, the canvases, the albums.
delete from weave.deliverables d
 where d.fills_gallery
   and not exists (
     select 1 from weave.package_elements e where e.deliverable_id = d.id
   );

-- Any that survive are still referenced by something this migration did not
-- expect, and are left alone rather than deleted out from under it. The flag
-- is cleared either way: after this it means nothing.
update weave.deliverables set fills_gallery = false where fills_gallery;

-- ---------------------------------------------------------------------------
-- How many pictures a booking is owed.
--
-- Counted off promised picture slots now. The deliverables join is gone with
-- the flag it depended on, which also means the number no longer changes
-- because somebody edited a catalogue row.
create or replace function weave.booking_promised_pictures(p_studio_id uuid, p_booking_id uuid)
returns numeric language sql stable set search_path = ''
as $$
  select nullif(sum(e.count::numeric * line.quantity), 0)
  from weave.booking_packages line
  join weave.package_elements e
    on e.studio_id = line.studio_id and e.package_id = line.package_id
  where line.studio_id = p_studio_id and line.booking_id = p_booking_id
    and e.mode = 'promised' and e.type = 'picture';
$$;
revoke all on function weave.booking_promised_pictures(uuid, uuid) from public, anon, authenticated;
grant execute on function weave.booking_promised_pictures(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- The templates, and the pointer to them.
alter table weave.packages drop column if exists gallery_template_id;
drop table if exists weave.gallery_template_sections;
drop table if exists weave.gallery_templates;
