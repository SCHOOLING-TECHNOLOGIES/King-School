# King School — état de reprise

Date de référence : 28 décembre 2026

Ce document transmet au développeur l’état connu du projet et les points à reprendre. Les consignes de ce document sont des notes de reprise, pas une autorisation de modifier les règles métier mises en attente.

## Référentiel du projet

- Dépôt : `SCHOOLING-TECHNOLOGIES/King-School`
- Branche principale : `main`
- PR #2 et PR #3 de synchronisation des phases 0 à 4 : fusionnées selon l’état précédemment confirmé dans GitHub.
- Dernier commit signalé après fusion : `7de469addff4554df2f90ae73ffaea543250effb`.
- Les dépôts sont actuellement privés, selon la dernière confirmation de l’utilisateur.
- Projet Supabase : `movysiygwvockkgxamof` (eu-west-1, PostgreSQL 17.12).
- Déploiement Vercel signalé : projet `king-school-frontend`, commit `7de469a`, statut READY; `/auth` répond 200 et `/` répond 404 au moment de la vérification antérieure.

## Supabase — état confirmé

### Dernière migration appliquée

`optimize_rls_auth_uid_initplan` (version distante `20261228203004`). Elle enveloppe les appels directs à `auth.uid()` dans les expressions RLS en sous-requête afin d’éviter leur réévaluation par ligne.

Vérification après application : 0 politique avec appel direct non enveloppé. Le changement porte sur l’évaluation des politiques et ne modifie pas leur périmètre logique.

### Avertissements toujours présents

Les 10 avertissements `multiple_permissive_policies` restent à revoir :

1. `classes`: `classes_gerer_prefet`, `classes_lire_perimetre`
2. `discipline_bands`: `discipline_bands_manage`, `discipline_bands_read`
3. `discipline_measures`: `discipline_measures_manage`, `discipline_measures_read`
4. `evaluations`: `evaluations_gerer_autorises`, `evaluations_lire_perimetre`
5. `matieres`: `matieres_gerer_prefet`, `matieres_lire_classe`
6. `notes`: `notes_gerer_autorises`, `notes_lire_perimetre`
7. `periodes_scolaires`: `periodes_discipline_read`, `periodes_gerer_prefet`, `periodes_lire_perimetre`
8. `student_changements`: `student_changements_gerer_prefet`, `student_changements_lire`
9. `student_parents`: `student_parents_gerer_prefet`, `student_parents_lire`
10. `students`: `students_gerer_prefet`, `students_lire_perimetre`

Ne pas les fusionner sans comparer leurs conditions `USING` et `WITH CHECK` et confirmer que l’ensemble des rôles et lignes accessibles reste identique. Les politiques permissives de lecture se combinent par OU.

### Historique des migrations distant connu

```text
20261205074157 profiles_rls_hardening
20261205074558 security_definer_scope
20261213201923 discipline_generic_config
20261213202457 discipline_publish_rls
20261213202951 discipline_period_scope
20261213203337 discipline_incident_alerts
20261213204408 phase4_saas_subscriptions_quotas_flexmobile
20261213205243 phase4_saas_rls_initplan_tuning
20261213215153 phase4_quota_atomic_enforcement
20261213230035 phase4_free_tier_quotas
20261214134959 parent_read_scope_and_quota_privacy
20261214145851 phase5_private_rls_helpers
20261228203004 optimize_rls_auth_uid_initplan
```

La synchronisation entre cet historique distant et les fichiers de migration du dépôt local n’a pas pu être revalidée dans cette reprise. Une revue antérieure a relevé des versions/noms divergents et une migration distante `phase4_free_tier_quotas` absente de la copie locale alors inspectée. Réconcilier les fichiers source avec la base avant toute nouvelle migration; ne pas modifier l’historique distant pour masquer un écart.

## Paiements — explicitement en attente

Ne pas créer, modifier ou déployer le modèle de paiements tant qu’une nouvelle instruction ne le demande pas. La décision métier notée pour référence est un paiement de 5 USD par année et par élève via Equity, réparti en 3 USD pour King School, 1 USD pour l’école et 1 USD pour la banque. Cette décision n’a pas été implémentée dans Supabase.

## Accès et limites de la reprise

- Le 28 décembre 2026, l’accès au processus local a échoué avec `CreateProcessSecurityEnvironment failed (HRESULT 0x8007000F)`. Le dépôt et les deux cahiers des charges cités depuis `C:\\Users\\lesen\\Downloads` n’ont donc pas pu être relus dans cette session.
- Aucun état Git local, diff non commité ou contenu des documents joints n’est certifié par ce fichier.
- Avant de continuer le développement, ouvrir/reprendre le dépôt sur `main`, comparer le contenu actuel à `7de469a`, puis synchroniser la migration distante `20261228203004` dans les fichiers de migration du dépôt après confirmation de leur format et convention de nommage.
- Lire `ROADMAP_ET_CAHIER_DES_CHARGES_KIN_SCHOOL_V2_0.pdf` et `.docx` avant de trancher les écarts fonctionnels. Les documents cités ne constituent pas à eux seuls des instructions d’exécuter le modèle de paiement, qui reste en attente selon la demande explicite de l’utilisateur.
