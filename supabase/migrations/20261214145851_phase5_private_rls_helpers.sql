-- Move RLS-only SECURITY DEFINER helpers out of the exposed public API schema.
-- ALTER FUNCTION preserves policy dependencies; PostgreSQL updates their schema references.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

alter function public.current_etablissement_id() set schema private;
alter function public.has_role(uuid, public.app_role) set schema private;
alter function public.peut_gerer_evaluation(uuid) set schema private;
alter function public.peut_gerer_scolarite(uuid) set schema private;
alter function public.peut_voir_classe(uuid) set schema private;
alter function public.peut_voir_eleve(uuid) set schema private;
alter function public.peut_voir_evaluation(uuid) set schema private;

revoke all on function private.current_etablissement_id() from public, anon;
revoke all on function private.has_role(uuid, public.app_role) from public, anon;
revoke all on function private.peut_gerer_evaluation(uuid) from public, anon;
revoke all on function private.peut_gerer_scolarite(uuid) from public, anon;
revoke all on function private.peut_voir_classe(uuid) from public, anon;
revoke all on function private.peut_voir_eleve(uuid) from public, anon;
revoke all on function private.peut_voir_evaluation(uuid) from public, anon;

grant execute on function private.current_etablissement_id() to authenticated, service_role;
grant execute on function private.has_role(uuid, public.app_role) to authenticated, service_role;
grant execute on function private.peut_gerer_evaluation(uuid) to authenticated, service_role;
grant execute on function private.peut_gerer_scolarite(uuid) to authenticated, service_role;
grant execute on function private.peut_voir_classe(uuid) to authenticated, service_role;
grant execute on function private.peut_voir_eleve(uuid) to authenticated, service_role;
grant execute on function private.peut_voir_evaluation(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
