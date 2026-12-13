begin;

-- The legacy free-text role on people is retired.
--
-- A person's job is now their configured position (falling back to
-- nothing until one is assigned), and their application access is their
-- system role. Keeping the old text column as a quiet fallback meant two
-- answers to "what does this person do?" on the same row, which is how
-- crew pickers, profiles and dashboards disagreed. The column goes; the
-- position records the configured jobs, and unassigned people read as
-- unassigned.

alter table weave.people drop column if exists role;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

commit;
