-- Lab-only FK indexes
-- These indexes cover FK columns that have no equivalent leading-key index.
-- Five remaining advisor notices are intentionally retained: an existing
-- composite index already covers the same two-column key set in reverse order.
begin;

create index if not exists ixfk_classes_titulaire_id on public.classes (titulaire_id);
create index if not exists ixfk_demandes_inscription_student_etab on public.demandes_inscription (student_id, etablissement_id);
create index if not exists ixfk_demandes_inscription_traite_par on public.demandes_inscription (traite_par);
create index if not exists ixfk_discipline_decisions_created_by on public.discipline_decisions (created_by);
create index if not exists ixfk_discipline_decisions_mesure_etab on public.discipline_decisions (mesure_id, etablissement_id);
create index if not exists ixfk_discipline_decisions_periode_etab on public.discipline_decisions (periode_id, etablissement_id);
create index if not exists ixfk_discipline_decisions_published_by on public.discipline_decisions (published_by);
create index if not exists ixfk_discipline_decisions_validated_by on public.discipline_decisions (validated_by);
create index if not exists ixfk_evaluations_auteur_id on public.evaluations (auteur_id);
create index if not exists ixfk_evaluations_periode_etab on public.evaluations (periode_id, etablissement_id);
create index if not exists ixfk_evaluations_validee_par on public.evaluations (validee_par);
create index if not exists ixfk_incidents_auteur_id on public.incidents (auteur_id);
create index if not exists ixfk_incidents_student_id on public.incidents (student_id);
create index if not exists ixfk_incidents_valide_par on public.incidents (valide_par);
create index if not exists ixfk_justificatifs_student_etab on public.justificatifs (student_id, etablissement_id);
create index if not exists ixfk_justificatifs_traite_par on public.justificatifs (traite_par);
create index if not exists ixfk_ks3_quota_usage_quota_id on public.ks3_quota_usage (quota_id);
create index if not exists ixfk_ks3_quota_usage_school_subscriber on public.ks3_quota_usage (school_subscriber_user_id);
create index if not exists ixfk_ks3_plan_quotas_quota_id on public.ks3_subscription_plan_quotas (quota_id);
create index if not exists ixfk_ks3_subscriptions_plan_id on public.ks3_subscriptions (plan_id);
create index if not exists ixfk_ks3_subscriptions_school_subscriber on public.ks3_subscriptions (school_subscriber_user_id);
create index if not exists ixfk_matieres_classe_etab on public.matieres (classe_id, etablissement_id);
create index if not exists ixfk_matieres_professeur_id on public.matieres (professeur_id);
create index if not exists ixfk_notes_student_id on public.notes (student_id);
create index if not exists ixfk_notes_log_auteur_id on public.notes_log (auteur_id);
create index if not exists ixfk_notes_log_evaluation_id on public.notes_log (evaluation_id);
create index if not exists ixfk_notes_log_student_id on public.notes_log (student_id);
create index if not exists ixfk_periodes_publiee_par on public.periodes_scolaires (publiee_par);
create index if not exists ixfk_presences_auteur_id on public.presences (auteur_id);
create index if not exists ixfk_presences_session_etab on public.presences (session_id, etablissement_id);
create index if not exists ixfk_presences_student_id on public.presences (student_id);
create index if not exists ixfk_roles_attribues_etablissement on public.roles_attribues (etablissement_id);
create index if not exists ixfk_sanctions_auteur_id on public.sanctions (auteur_id);
create index if not exists ixfk_sanctions_incident_id on public.sanctions (incident_id);
create index if not exists ixfk_sessions_appel_auteur_id on public.sessions_appel (auteur_id);
create index if not exists ixfk_sessions_appel_classe_etab on public.sessions_appel (classe_id, etablissement_id);
create index if not exists ixfk_student_changements_ancienne_classe_etab on public.student_changements (ancienne_classe_id, etablissement_id);
create index if not exists ixfk_student_changements_auteur_id on public.student_changements (auteur_id);
create index if not exists ixfk_student_changements_etablissement on public.student_changements (etablissement_id);
create index if not exists ixfk_student_changements_nouvelle_classe_etab on public.student_changements (nouvelle_classe_id, etablissement_id);
create index if not exists ixfk_student_changements_student_etab on public.student_changements (student_id, etablissement_id);
create index if not exists ixfk_student_parents_etablissement on public.student_parents (etablissement_id);
create index if not exists ixfk_student_parents_student_etab on public.student_parents (student_id, etablissement_id);

do $$
declare
  v_expected integer := 43;
  v_actual integer;
begin
  select count(*) into v_actual
  from pg_indexes
  where schemaname='public'
    and indexname in ('ixfk_classes_titulaire_id', 'ixfk_demandes_inscription_student_etab', 'ixfk_demandes_inscription_traite_par', 'ixfk_discipline_decisions_created_by', 'ixfk_discipline_decisions_mesure_etab', 'ixfk_discipline_decisions_periode_etab', 'ixfk_discipline_decisions_published_by', 'ixfk_discipline_decisions_validated_by', 'ixfk_evaluations_auteur_id', 'ixfk_evaluations_periode_etab', 'ixfk_evaluations_validee_par', 'ixfk_incidents_auteur_id', 'ixfk_incidents_student_id', 'ixfk_incidents_valide_par', 'ixfk_justificatifs_student_etab', 'ixfk_justificatifs_traite_par', 'ixfk_ks3_quota_usage_quota_id', 'ixfk_ks3_quota_usage_school_subscriber', 'ixfk_ks3_plan_quotas_quota_id', 'ixfk_ks3_subscriptions_plan_id', 'ixfk_ks3_subscriptions_school_subscriber', 'ixfk_matieres_classe_etab', 'ixfk_matieres_professeur_id', 'ixfk_notes_student_id', 'ixfk_notes_log_auteur_id', 'ixfk_notes_log_evaluation_id', 'ixfk_notes_log_student_id', 'ixfk_periodes_publiee_par', 'ixfk_presences_auteur_id', 'ixfk_presences_session_etab', 'ixfk_presences_student_id', 'ixfk_roles_attribues_etablissement', 'ixfk_sanctions_auteur_id', 'ixfk_sanctions_incident_id', 'ixfk_sessions_appel_auteur_id', 'ixfk_sessions_appel_classe_etab', 'ixfk_student_changements_ancienne_classe_etab', 'ixfk_student_changements_auteur_id', 'ixfk_student_changements_etablissement', 'ixfk_student_changements_nouvelle_classe_etab', 'ixfk_student_changements_student_etab', 'ixfk_student_parents_etablissement', 'ixfk_student_parents_student_etab');
  if v_actual <> v_expected then
    raise exception 'Expected % FK indexes, found %', v_expected, v_actual;
  end if;
end
$$;

commit;
