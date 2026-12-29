-- PROPOSITION ONLY — not applied to the live database.
-- Scope: prevent all notes_log reads from crossing the active school boundary.
-- Preconditions: private.current_etablissement_id(), private.has_role(uuid, public.app_role)
-- and private.peut_voir_evaluation(uuid) already exist and are granted to authenticated.

drop policy if exists notes_log_lire on public.notes_log;

create policy notes_log_lire
on public.notes_log
for select
to authenticated
using (
  etablissement_id = (select private.current_etablissement_id())
  and (
    (select private.has_role((select auth.uid()), 'dir'::public.app_role))
    or (select private.has_role((select auth.uid()), 'direction'::public.app_role))
    or (
      (select private.has_role((select auth.uid()), 'prof'::public.app_role))
      and (select private.peut_voir_evaluation(evaluation_id))
    )
  )
);

-- Do not grant Parent access to notes_log: it is an audit history, not a Parent feed.
-- Verify with two school tenants and each role before shipping this as a timestamped migration.
