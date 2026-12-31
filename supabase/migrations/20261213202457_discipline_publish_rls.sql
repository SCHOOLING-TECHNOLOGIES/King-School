begin;

-- Publication directe limitée par une politique RLS et le trigger immuable;
-- cela retire l’endpoint SECURITY DEFINER exposé de l’API REST.
revoke execute on function public.discipline_publish_decision(uuid) from public, anon, authenticated;
drop function public.discipline_publish_decision(uuid);
grant update(parent_visible) on public.discipline_decisions to authenticated;
create policy discipline_decisions_publish on public.discipline_decisions for update to authenticated
using (etablissement_id=public.current_etablissement_id() and public.has_role(auth.uid(),'disc'::public.app_role))
with check (etablissement_id=public.current_etablissement_id() and public.has_role(auth.uid(),'disc'::public.app_role));

commit;

