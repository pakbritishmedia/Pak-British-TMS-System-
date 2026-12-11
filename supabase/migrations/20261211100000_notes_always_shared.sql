-- Notes are no longer private. Every note is shown, as a status, to colleagues in the
-- same company and to Super Admin (through shared_notes() and team_notes()).
-- The "Only me" option is gone from the app; here the database also refuses a private
-- note, so none can be created or kept through the API either.

-- New notes are shared unless a value is given.
alter table public.personal_notes alter column is_shared set default true;

-- Notes saved as private earlier become visible too. The updated-at trigger is paused for
-- this one statement so the old notes do not all jump to the top of the "latest" lists.
alter table public.personal_notes disable trigger set_updated_at;
update public.personal_notes set is_shared = true where not is_shared;
alter table public.personal_notes enable trigger set_updated_at;

alter table public.personal_notes
  add constraint personal_notes_always_shared check (is_shared);
