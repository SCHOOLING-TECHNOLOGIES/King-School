-- KIN SCHOOL security hardening for SECURITY DEFINER helpers.
-- RLS policies call has_role() for the current user; reject cross-user RPC probes.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO pg_catalog
AS $function$
  SELECT _user_id = (SELECT auth.uid())
     AND EXISTS (
       SELECT 1
       FROM public.user_roles ur
       JOIN public.profiles p ON p.id = ur.user_id
       LEFT JOIN public.etablissements e ON e.id = ur.etablissement_id
       WHERE ur.user_id = _user_id
         AND ur.role = _role
         AND p.actif
         AND (ur.etablissement_id IS NULL OR e.actif)
     );
$function$;

ALTER FUNCTION public.current_etablissement_id() SET search_path = pg_catalog;
ALTER FUNCTION public.peut_gerer_evaluation(uuid) SET search_path = pg_catalog;
ALTER FUNCTION public.peut_gerer_scolarite(uuid) SET search_path = pg_catalog;
ALTER FUNCTION public.peut_voir_classe(uuid) SET search_path = pg_catalog;
ALTER FUNCTION public.peut_voir_eleve(uuid) SET search_path = pg_catalog;
ALTER FUNCTION public.peut_voir_evaluation(uuid) SET search_path = pg_catalog;
