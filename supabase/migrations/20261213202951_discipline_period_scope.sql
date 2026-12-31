begin;

create policy periodes_discipline_read on public.periodes_scolaires for select to authenticated
using (etablissement_id=public.current_etablissement_id() and public.has_role(auth.uid(),'disc'::public.app_role));

commit;

