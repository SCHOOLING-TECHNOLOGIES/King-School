-- Annule 0006, 0005 et 0004. À exécuter après RETOUR-ARRIERE-1, seulement pour retrouver la base du 26/12/2026.
begin;
do $$ begin
  if to_regclass('public.documents_eleves') is not null or to_regclass('public.roles_attribues') is not null then
    raise exception 'RETOUR ARRÊTÉ, rien n''a été modifié. Exécutez d''abord RETOUR-ARRIERE-1-propositions.sql.';
  end if;
end $$;
-- Refuse de supprimer des données. Pour passer outre après une sauvegarde, exécuter dans la même requête,
-- avant ce script : set kinschool.supprimer_donnees = 'oui';
do $$
declare v text := '';
begin
  if coalesce(current_setting('kinschool.supprimer_donnees', true), '') = 'oui' then return; end if;
  if exists (select 1 from public.horaires_cours) then v := v || ' horaires,'; end if;
  if exists (select 1 from public.convocations) then v := v || ' convocations,'; end if;
  if exists (select 1 from public.paiements) then v := v || ' paiements,'; end if;
  if exists (select 1 from public.ajustements_frais) then v := v || ' ajustements de frais,'; end if;
  if v <> '' then raise exception 'RETOUR ARRÊTÉ, rien n''a été modifié. Données à sauvegarder :%', rtrim(v, ','); end if;
end $$;

drop trigger matiere_professeur_horaires_sync on public.matieres;
drop function public.enregistrer_paiement(uuid, uuid, numeric, text, text, text, date, text);
drop table public.horaires_cours, public.convocations, public.paiements, public.compteurs_paiements, public.ajustements_frais;
drop function public.sync_horaire_professeur(), public.peut_voir_horaires(uuid), public.peut_voir_convocation(uuid), public.peut_voir_frais(uuid),
  public.definir_taux_usd_cdf(uuid, uuid, numeric), public.definir_ajustement_frais(uuid, uuid, numeric, text);
alter table public.matieres drop constraint matieres_id_classe_ecole_unique;
notify pgrst, 'reload schema';
commit;
