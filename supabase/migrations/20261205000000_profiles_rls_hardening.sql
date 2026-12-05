-- KIN SCHOOL security hardening
-- Keep personal profiles private to their owner. Cross-user display names must
-- be exposed through narrowly scoped views/RPCs after their authorization is reviewed.
DROP POLICY IF EXISTS "Lire sa fiche et celles des comptes dont on voit le rôle" ON public.profiles;

CREATE POLICY "Lire uniquement sa propre fiche"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = (SELECT auth.uid()));

-- This function is intended only for the trusted event-trigger mechanism.
-- It must not be callable through client roles.
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
