begin;

-- Retire the free-text business_category column on weave.studios.
--
-- Structured business domains (20270119000000) now hold what the organisation
-- DOES, in its own rows; a free-text sentence beside them would be a second,
-- weaker copy of the same fact. Legal form stays in organization_type —
-- "Limited company" is a genuinely free-text fact and domains do not hold it.
--
-- Every studio's business_category is null (verified before this migration),
-- so dropping the column loses nothing. The profile form field goes with it.

alter table weave.studios drop column if exists business_category;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
