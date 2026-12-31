# Inventaire des migrations Supabase — 31 décembre 2026

Projets :
- Security Lab Free : `rwlauafxswyuxwortzeo`
- Production : `movysiygwvockkgxamof`

Cet inventaire est un export des journaux `supabase_migrations.schema_migrations` lus via l'intégration Supabase le 31 décembre 2026. Il distingue explicitement les versions appliquées des fichiers candidats présents dans GitHub.

## Security Lab — 28 versions enregistrées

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
| 20261231104539 | opt_gateway_checkout_intents_and_webhooks |
| 20261231104919 | opt_checkout_single_pending_refunds_and_replay |
| 20261231104933 | fix_opt_gateway_checkout_safety |
| 20261231105418 | opt_refund_manual_review_no_auto_cancel |\n| 20261231105631 | opt_checkout_quarantine_uncertain_provider_response |
| 20261231105631 | opt_checkout_quarantine_uncertain_provider_response |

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
| 20261231104539 | opt_gateway_checkout_intents_and_webhooks | Table d'intents/RPC school-only au Lab ; candidat Production, non appliqué |
| 20261231104919 | opt_checkout_single_pending_refunds_and_replay | Expiration 60 min et index un intent ouvert par école ; fichier source reconstruit à partir des effets vérifiés du journal Lab |
| 20261231104933 | fix_opt_gateway_checkout_safety | Regex URL, expiration, verrou par école et garde-fous de checkout ; candidat Production, non appliqué |
| 20261231105418 | opt_refund_manual_review_no_auto_cancel | Refund = transaction refunded et revue manuelle, sans annulation automatique des données/abonnement ; source restaurée depuis la définition live Lab |\n| 20261231105631 | opt_checkout_quarantine_uncertain_provider_response | RPC service_role pour mettre une réponse fournisseur incertaine en revue et bloquer les doubles demandes ; non appliquée en Production |
| 20261231105631 | opt_checkout_quarantine_uncertain_provider_response | RPC service_role qui met en revue manuelle une intention après réponse fournisseur incertaine, pour éviter une deuxième session automatique ; candidat Production non appliqué |

## Écarts et garde-fous

- Le Lab et la Production ont des historiques distincts : ne pas réécrire ou fusionner les versions historiques pour forcer une correspondance numérique.
- Les deux projets ont été contrôlés séparément. Le Lab reste un projet Free indépendant.
- La branche Supabase liée `main` du projet Production était toujours `MIGRATIONS_FAILED` lors de ce contrôle ; son historique de replay n'est pas réparé par la simple présence d'une PR GitHub.
- PR #8 reste en brouillon et non fusionnée. Aucun des huit candidats ci-dessus n'a été appliqué en Production.
- Les futures migrations doivent utiliser les numéros exacts enregistrés dans le journal Supabase du projet cible. Les tests Lab doivent se terminer avant toute proposition Production.
- L'inventaire ne remplace pas la revue de chaque fichier SQL ni l'examen des logs de la branche Preview.

## Sources techniques

- Projet Security Lab : liste de migrations Supabase du 31/12/2026.
- Projet Production : liste de migrations Supabase du 31/12/2026.
- PR #6 : corrections et recettes Lab.
- PR #8 : historique Production et migrations candidates.


## OPT Gateway — contrôle du 31 décembre 2026

- Security Lab : 28 migrations ; Production : 14 migrations. Le journal Production est inchangé.
- Les versions 20261231104539, 20261231104919, 20261231104933, 20261231105418 et 20261231105631 sont appliquées au Lab et candidates de revue dans PR #8 ; elles ne sont pas appliquées en Production.
- Les fichiers de source des versions 104919 et 105418 ont été restaurés à partir des effets/definitions observés sur le Lab ; ils sont clairement commentés comme sources reconstruites, pas présentés comme des exports binaires historiques.
- Test SQL checkout/webhook/refund en transaction annulée : success event idempotent, refund marque la transaction comme `refunded` et place l'intent en `review_required` ; l'abonnement reste actif pour décision humaine. Zéro résidu après ROLLBACK.
- Les fonctions Edge de checkout/webhook sont actives uniquement dans le Lab et fail-closed ; aucune clé marchande n'a été utilisée.


## État OPT après la dernière migration Lab

- Le journal Lab contient 28 migrations ; la dernière est `20261231105631_opt_checkout_quarantine_uncertain_provider_response`.
- L'intention de checkout expire après 60 minutes ; un seul checkout ouvert par école est autorisé. Un seul abonnement courant d'école est imposé par l'index unique historique `ks3_one_current_school_sub`.
- Réponse OPT incertaine, session invalide, divergence montant/devise, ou persistance impossible : intent en `review_required` par une RPC réservée à service_role. Une nouvelle tentative ne crée pas automatiquement une deuxième session.
- Test transactionnel post-correctif : un succès crée une souscription, le rejeu du même événement est idempotent, le remboursement passe en revue manuelle et conserve l'abonnement actif, un deuxième checkout école est refusé, un échec n'active rien, et un montant divergent est mis en quarantaine.
- Après ROLLBACK : `ks3_checkout_intents=0`, souscriptions OPT=0, transactions OPT=0, reçus OPT=0.
- Migrations Production correspondantes dans PR #8 uniquement ; non appliquées en Production.


## Quarantaine checkout — migration 20261231105631

- RPC `ks3_mark_checkout_intent_review(uuid,text)` en `SECURITY DEFINER`, EXECUTE uniquement `service_role`.
- En cas de délai réseau, réponse provider incertaine, réponse invalide, montant divergent ou échec d'enregistrement de session, `saas-checkout` place l'intent en `review_required`.
- La procédure bloque une deuxième demande au niveau de l'école tant que l'intent incertain n'a pas été revu. Cela évite un double paiement si OPT a créé une session mais que la réponse a été perdue.
- Test SQL transactionnel : intent créé, marqué `provider_request_uncertain`, deuxième checkout refusé ; rollback exécuté et zéro intent résiduel.
- Migration appliquée au Lab uniquement, source candidate dans PR #8, Production inchangée.
