-- Gallery templates come back, because dropping them was not what was asked.
--
-- `20261228000000_a_package_is_the_gallery` moved the gallery's shape onto
-- the package and then dropped `gallery_templates` and
-- `gallery_template_sections` along with it, on the reasoning that a package
-- performs that act itself. Half of that reasoning was wrong and the other
-- half was out of scope:
--
--   WRONG: that file says no interface ever made a template. One does —
--   `saveGalleryAsTemplate`, reached from a booking's gallery panel, which
--   takes a finished gallery and keeps its shape. What was never wired is the
--   PACKAGE pointer: nothing set `packages.gallery_template_id`, so no package
--   ever opened a gallery in a shape anybody had saved. That pointer is the
--   thing that was redundant, and it stays dropped.
--
--   OUT OF SCOPE: the decision taken was that a package absorbs the gallery's
--   appearance AND that templates remain for galleries made with no package
--   behind them — a gallery a studio makes by hand, off a booking with no
--   offer attached, which is most of what a studio does before it has written
--   any packages at all. Dropping the tables took that away.
--
-- Nothing was lost in the round trip: both tables held zero rows, which is
-- the only reason this reads as a restoration rather than a recovery.
create table if not exists weave.gallery_templates (
  id            uuid primary key default gen_random_uuid(),
  studio_id     uuid not null references weave.studios(id) on delete cascade,
  name          text not null,
  may_download  boolean not null default true,
  price_list_id uuid references weave.price_lists(id) on delete set null,
  gallery_theme text not null default 'paper',
  gallery_font  text not null default 'modern',
  gallery_grid  text not null default 'story',
  cover_style   text not null default 'single',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists weave.gallery_template_sections (
  id                 uuid primary key default gen_random_uuid(),
  template_id        uuid not null references weave.gallery_templates(id) on delete cascade,
  name               text not null,
  position           integer not null default 0,
  visible_to_clients boolean not null default true,
  created_at         timestamptz not null default now()
);

create index if not exists gallery_templates_studio_idx
  on weave.gallery_templates (studio_id);
create index if not exists gallery_template_sections_template_idx
  on weave.gallery_template_sections (template_id, position);

comment on table weave.gallery_templates is
  'A shape kept off a finished gallery, for the next gallery made BY HAND. A '
  'package does not point at one: a package carries the gallery''s shape '
  'itself, because a package IS the gallery.';
