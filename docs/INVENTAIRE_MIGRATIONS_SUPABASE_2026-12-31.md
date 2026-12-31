# Inventaire des migrations Supabase — 31 décembre 2026

Projets :
- Security Lab Free : `rwlauafxswyuxwortzeo`
- Production : `movysiygwvockkgxamof`

Cet inventaire est un export des journaux `supabase_migrations.schema_migrations` lus via l'intégration Supabase le 31 décembre 2026. Il distingue explicitement les versions appliquées des fichiers candidats présents dans GitHub.

## Security Lab — 23 versions enregistrées

| Version | Nom |
|---|---|
| 20261229232132 | security_lab_schema_baseline |
| 20261229232135 | security_lab_routines_triggers_views |
| 20261229232218 | security_lab_rls_policies_grants |
| 20261229232234 | validate_notes_log_tenant_scope |
| 20261229232236 | validate_discipline_trigger_private_helpers |
| 20261229232300 | security_lab_private_storage_existing_grants |
| 20261229232311 | security_lab_default_grants_postgres |
| 20261229232714 | security_lab_parent_visible_column_grant |
| 20261230000006 | security_lab_consolidate_select_policies |
| 20261230000017 | security_lab_remove_duplicate_period_policies |
| 20261230061228 | add_admin_and_minedu_app_roles |
| 20261230061409 | school_spaces_parent_prof_and_bulletin_domain |
| 20261230062430 | add_student_details_jsonb |
| 20261230230749 | documents_eleves_private_tenant |
| 20261230231504 | documents_eleves_service_role_minimal_crud |
| 20261230233257 | inscriptions_online_secure_tenant |
| 20261231004939 | king_school_e2e_cleanup_lab_only |
| 20261231005034 | king_school_e2e_cleanup_result_limit |
| 20261231094550 | revoke_excess_service_role_privileges_lab_only |
| 20261231094956 | revoke_non_dml_table_privileges |
| 20261231095418 | add_fk_indexes_after_inventory |
| 20261231100906 | saas_school_plans_3_6_12 |
| 20261231101312 | quota_rpc_school_admin_roles |

## Production — 14 versions enregistrées

| Version | Nom |
|---|---|
| 20261205074157 | profiles_rls_hardening |
| 20261205074558 | security_definer_scope |
| 20261213201923 | discipline_generic_config |
| 20261213202457 | discipline_publish_rls |
| 20261213202951 | discipline_period_scope |
| 20261213203337 | discipline_incident_alerts |
| 20261213204408 | phase4_saas_subscriptions_quotas_flexmobile |
| 20261213205243 | phase4_saas_rls_initplan_tuning |
| 20261213215153 | phase4_quota_atomic_enforcement |
| 20261213230035 | phase4_free_tier_quotas |
| 20261214134959 | parent_read_scope_and_quota_privacy |
| 20261214145851 | phase5_private_rls_helpers |
| 20261228203004 | optimize_rls_auth_uid_initplan |
| 20261231001813 | consolidate_tenant_select_policies |

## Migrations candidates versionnées dans PR #8 — non appliquées en Production

| Version | Nom | État |
|---|---|---|
| 20261231094956 | revoke_non_dml_table_privileges | Appliquée au Lab et proposée pour Production ; non appliquée en Production |
| 20261231095418 | add_fk_indexes_after_inventory | 43 index créés au Lab ; 40 index candidats pour Production, non appliqués |
| 20261231100906 | saas_school_plans_3_6_12 | 9 plans catalogues créés au Lab ; candidat Production, non appliqué |
| 20261231101312 | quota_rpc_school_admin_roles | RPC école uniquement et rôles Préfet/DA au Lab ; candidat Production, non appliqué |

## Écarts et garde-fous

- Le Lab et la Production ont des historiques distincts : ne pas réécrire ou fusionner les versions historiques pour forcer une correspondance numérique.
- Les deux projets ont été contrôlés séparément. Le Lab reste un projet Free indépendant.
- La branche Supabase liée `main` du projet Production était toujours `MIGRATIONS_FAILED` lors de ce contrôle ; son historique de replay n'est pas réparé par la simple présence d'une PR GitHub.
- PR #8 reste en brouillon et non fusionnée. Aucun des quatre candidats ci-dessus n'a été appliqué en Production.
- Les futures migrations doivent utiliser les numéros exacts enregistrés dans le journal Supabase du projet cible. Les tests Lab doivent se terminer avant toute proposition Production.
- L'inventaire ne remplace pas la revue de chaque fichier SQL ni l'examen des logs de la branche Preview.

## Sources techniques

- Projet Security Lab : liste de migrations Supabase du 31/12/2026.
- Projet Production : liste de migrations Supabase du 31/12/2026.
- PR #6 : corrections et recettes Lab.
- PR #8 : historique Production et migrations candidates.
