# Recette — réalignement de l'historique des migrations Supabase

Date : 31 décembre 2026  
Dépôt : SCHOOLING-TECHNOLOGIES/King-School  
Branche : security/fixes-nonintegrations-2026-12-29  
Portée : fichiers Git uniquement ; aucun DDL ou changement Auth sur Production.

## Référence base principale

L'inventaire en lecture seule de `supabase_migrations.schema_migrations` du projet principal retourne 13 versions appliquées :

| Version | Migration |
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

Les versions des fichiers historiques divergeaient des versions réellement enregistrées. Plusieurs fichiers portaient seulement le préfixe de date à 8 chiffres ; deux migrations initiales portaient un horodatage différent ; une migration appliquée (20261228203004) manquait du dépôt. Trois fichiers avaient un SQL différent de l'historique enregistré, et un fichier nommé `phase4_saas_rpc` contenait un ancien RPC non présent dans l'historique appliqué. Le SQL utilisé pour les 13 fichiers canoniques provient maintenant du registre de migrations du projet principal.

## Migrations candidates présentes dans le Security Lab

| Version | Migration |
|---|---|
| 20261230061228 | add_admin_and_minedu_app_roles |
| 20261230061409 | school_spaces_parent_prof_and_bulletin_domain |
| 20261230062430 | add_student_details_jsonb |
| 20261230230749 | documents_eleves_private_tenant |
| 20261230231504 | documents_eleves_service_role_minimal_crud |
| 20261230233257 | inscriptions_online_secure_tenant |

Les 6 fichiers de ces migrations candidates ont été alignés sur l'historique enregistré dans le Lab. Les migrations bootstrap du Laboratoire (copie synthétique et préparation des policies) restent propres au test et ne sont pas ajoutées au dépôt produit.

## Vérifications et limites

- La lecture du registre Production est restée en lecture seule.
- Aucun `supabase migration repair` n'a été exécuté.
- Aucune migration candidate n'a été appliquée à Production.
- Le status Supabase de la branche liée `main` était `MIGRATIONS_FAILED` avant cette correction ; une nouvelle exécution de Preview est nécessaire pour constater si le réalignement résout l'échec.
- GitHub Actions #79 était toujours `queued` et sans steps disponibles au dernier contrôle. La nouvelle tête doit donner lieu à une nouvelle exécution ; sa conclusion doit être vérifiée avant de déclarer la CI verte.
- Le déploiement Vercel reste hors périmètre et n'a pas été modifié.
- L'E2E HTTP authentifié des handlers (inscriptions/résultats) et l'E2E des octets Storage restent à exécuter sur une Preview/staging reliée au Lab.
- Supabase estime une branche de développement à 0,01344 USD/heure. Aucune branche payante supplémentaire n'a été créée.

Le chantier reste ouvert jusqu'à validation d'une CI verte sur la tête courante, de la Preview, des appels HTTP réels et de la revue des écarts de sécurité Production.


## Policies RLS — candidate de consolidation (non appliquée à Production)

L'audit courant sur Production confirme 10 avertissements `multiple_permissive_policies`. Les policies `ALL` (gestion) et `SELECT` (lecture) se chevauchent pour les mêmes rôles sur 10 tables. Le SQL exact de la migration Lab `20261230000006_security_lab_consolidate_select_policies` a été ajouté à la branche. Il fusionne les prédicats de lecture en une policy SELECT par table et recrée séparément INSERT/UPDATE/DELETE avec les mêmes garde-fous d'établissement et de rôle. Le Lab avait déjà cette migration appliquée et l'Advisor du Lab ne retourne plus cette catégorie de warning.

Production reste intacte : les 10 warnings y sont encore présents, dans l'attente de validation Preview et d'une approbation explicite de déploiement.
