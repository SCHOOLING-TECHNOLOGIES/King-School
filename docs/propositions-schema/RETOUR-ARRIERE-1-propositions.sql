-- Annule les fichiers 07 à 01. À exécuter en une seule fois : tout est annulé, ou rien ne change.
-- Restent en place, sans effet : les valeurs 'admin' et 'minedu_admin' du type app_role (PostgreSQL ne sait pas les
-- retirer) et l'espace de fichiers 'dossiers-eleves', à supprimer depuis l'écran Storage de Supabase s'il est vide.
begin;
-- Refuse de supprimer des données. Pour passer outre après une sauvegarde, exécuter dans la même requête,
-- avant ce script : set kinschool.supprimer_donnees = 'oui';
do $$
declare v text := '';
begin
  if coalesce(current_setting('kinschool.supprimer_donnees', true), '') = 'oui' then return; end if;
  if exists (select 1 from public.demandes_inscription) then v := v || ' demandes d''inscription,'; end if;
  if exists (select 1 from public.acces_resultats) then v := v || ' codes de résultats,'; end if;
  if exists (select 1 from public.documents_eleves) then v := v || ' documents des élèves,'; end if;
  if exists (select 1 from public.bulletins_eleves) then v := v || ' bulletins,'; end if;
  if exists (select 1 from public.students where details <> '{}'::jsonb) then v := v || ' dossiers des élèves,'; end if;
  if exists (select 1 from public.evaluations where colonne is not null) then v := v || ' périodes des évaluations,'; end if;
  if exists (select 1 from public.etablissements where province <> '' or commune <> '' or code_ecole <> '' or inscriptions_ouvertes or resultats_en_ligne) then v := v || ' informations des écoles,'; end if;
  if exists (select 1 from public.matieres where domaine <> '') then v := v || ' domaines des matières,'; end if;
  if exists (select 1 from public.roles_attribues group by user_id having count(*) > 1) then v := v || ' comptes à plusieurs rôles,'; end if;
  if v <> '' then raise exception 'RETOUR ARRÊTÉ, rien n''a été modifié. Données à sauvegarder :%', rtrim(v, ','); end if;
end $$;

-- Ces deux cas n'ont pas d'équivalent dans l'ancienne version : ils bloquent toujours.
do $$ begin
  if exists (select 1 from public.user_roles where role::text in ('admin','minedu_admin')) then
    raise exception 'RETOUR ARRÊTÉ, rien n''a été modifié. Supprimez d''abord les comptes Ministère et Directeur administratif, ou changez leur rôle.';
  end if;
  if exists (select 1 from public.ks3_subscriptions s join public.ks3_subscription_plans p on p.id = s.plan_id
      where p.code ~ '^(essentiel|pro|premium)_(mensuel|annuel)$')
    or exists (select 1 from public.ks3_subscription_plans where billing_period_months <> 3 and code !~ '^(essentiel|pro|premium)_(mensuel|annuel)$') then
    raise exception 'RETOUR ARRÊTÉ, rien n''a été modifié. Des abonnements utilisent les nouvelles offres : supprimez d''abord les abonnements d''essai (table ks3_subscriptions).';
  end if;
end $$;

-- 07
drop table public.documents_eleves, public.bulletins_eleves;
drop index public.evaluations_colonne_idx;
alter table public.evaluations drop column colonne;
alter table public.matieres drop column domaine;
alter table public.etablissements drop column province, drop column commune, drop column code_ecole;
alter table public.students drop column details;
-- 06
drop function public.accepter_demande_inscription(uuid, uuid, uuid);
drop function public.compter_tentative(text, integer, integer);
drop table public.demandes_inscription, public.acces_resultats, public.tentatives_publiques;
alter table public.etablissements drop column inscriptions_ouvertes, drop column resultats_en_ligne;
-- 05
revoke select on public.students from authenticated;
grant select on public.students to authenticated;
-- 04 : les limites de l'offre gratuite existaient avant, elles restent.
drop function public.ks3_traiter_evenement_paiement(text, text, text, text, bigint, text);
delete from public.ks3_subscription_plan_quotas where plan_id in
  (select id from public.ks3_subscription_plans where code ~ '^(essentiel|pro|premium)_(mensuel|annuel)$');
delete from public.ks3_subscription_plans where code ~ '^(essentiel|pro|premium)_(mensuel|annuel)$';
alter table public.ks3_subscription_plans drop constraint ks3_subscription_plans_billing_period_months_check;
alter table public.ks3_subscription_plans add constraint ks3_subscription_plans_billing_period_months_check check (billing_period_months = 3);
-- 03
drop function public.statistiques_ministere();
-- 02
drop trigger user_roles_controle on public.user_roles;
drop table public.roles_attribues;
drop function public.controler_role_attribue(), public.controler_role_actif(),
  public.choisir_role_actif(uuid, public.app_role), public.definir_roles_compte(uuid, uuid, public.app_role[]);
alter table public.user_roles drop constraint user_roles_ecole_selon_role;
alter table public.user_roles add constraint user_roles_ecole_selon_role check ((role = 'plateforme') = (etablissement_id is null));
CREATE OR REPLACE FUNCTION private.peut_voir_classe(_classe_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  select exists (
    select 1 from public.classes c
    join public.user_roles ur on ur.etablissement_id = c.etablissement_id and ur.user_id = auth.uid()
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = c.etablissement_id
    where c.id = _classe_id and p.actif and e.actif and (
      ur.role in ('dir','direction','disc','caisse','surv')
      or (ur.role = 'prof' and exists (
        select 1 from public.matieres m where m.classe_id = c.id and m.professeur_id = ur.user_id
      ))
      or (ur.role = 'parent' and exists (
        select 1 from public.students s join public.student_parents sp on sp.student_id = s.id
        where s.classe_id = c.id and sp.parent_user_id = ur.user_id
      ))
    )
  )
$function$;
CREATE OR REPLACE FUNCTION private.peut_voir_eleve(_eleve_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  select exists (
    select 1 from public.students s
    join public.user_roles ur on ur.etablissement_id = s.etablissement_id and ur.user_id = auth.uid()
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = s.etablissement_id
    where s.id = _eleve_id and p.actif and e.actif and (
      ur.role in ('dir','direction','disc','caisse','surv')
      or (ur.role = 'prof' and exists (
        select 1 from public.matieres m where m.classe_id = s.classe_id and m.professeur_id = ur.user_id
      ))
      or (ur.role = 'parent' and exists (
        select 1 from public.student_parents sp where sp.student_id = s.id and sp.parent_user_id = ur.user_id
      ))
    )
  )
$function$;

notify pgrst, 'reload schema';
commit;
