begin;

-- The booking form designed in Booking forms is one form with two doors: the
-- public link a client fills, and the internal form staff fill when taking a
-- booking. These standard fields are the internal form's own — phone,
-- occasions, the agreed outfit/picture counts, the confirmed scheduled
-- day/time and the promised delivery day. Scheduled and delivery are
-- internal-only in the renderers; the rest a client may also be asked.
alter table weave.booking_forms
  add column if not exists ask_phone boolean not null default false,
  add column if not exists ask_scheduled boolean not null default false,
  add column if not exists ask_delivery boolean not null default false,
  add column if not exists ask_occasions boolean not null default false,
  add column if not exists ask_outfits boolean not null default false,
  add column if not exists ask_pictures boolean not null default false;

-- The standard form is the internal form every studio starts from, so it
-- carries the full internal field set from the start.
update weave.booking_forms
  set ask_phone = true, ask_scheduled = true, ask_delivery = true,
      ask_occasions = true, ask_outfits = true, ask_pictures = true
  where is_standard;

notify pgrst, 'reload schema';
commit;
