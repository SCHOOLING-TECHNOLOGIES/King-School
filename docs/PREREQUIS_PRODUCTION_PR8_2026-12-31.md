# Pré-requis et ordre de migration Production — PR #8

Date de contrôle : 31 décembre 2026  
Projet Production : `movysiygwvockkgxamof`  
Statut : candidat de revue uniquement. Aucune action SQL ou déploiement Edge n'a été exécuté en Production.

## Constat réel avant changement

| Objet | État Production observé |
|---|---|
| Journal Supabase | 14 migrations enregistrées |
| `app_role` | contient `caisse, dir, direction, disc, parent, plateforme, prof, surv` ; pas de `admin` ni `minedu_admin` |
| `roles_attribues` | table absente |
| `matieres.domaine` | colonne absente |
| `user_roles` | 0 ligne au contrôle |
| `ks3_subscription_plans` | 0 ligne |
| `ks3_subscriptions` | 0 ligne |
| `ks3_quota_definitions` | 6 lignes, toutes audience `school` |
| `ks3_quota_usage` | 0 ligne |
| Edge Function existante | ancienne `quota-gate` v1 active, `verify_jwt=true` |

### Ancienne `quota-gate` Production

La fonction déjà présente n'a pas été créée ou modifiée par ce chantier. Son code :
- accepte `audience=school|parent` ;
- vérifie un rôle Parent pour le chemin Parent ;
- pour le chemin école, ne reconnaît que `dir` (Préfet) et vérifie que le demandeur est le titulaire de la souscription ;
- utilise les variables historiques `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY`.

La RPC Production `ks3_consume_quota` reste également school/parent et son EXECUTE est réservé à `service_role`. Les six définitions réellement présentes sont toutefois school-only ; aucun plan, abonnement ou usage n'est enregistré. Ne pas déployer la nouvelle quota-gate isolément avant les prérequis DB.

## Dépendances candidates ajoutées à la PR #8

Les deux migrations préalables suivantes, déjà validées dans le Security Lab, ont été ajoutées à cette branche avant les migrations SaaS/quota :

1. `20261230061228_add_admin_and_minedu_app_roles.sql` — ajoute les valeurs enum `admin` et `minedu_admin`.
2. `20261230061409_school_spaces_parent_prof_and_bulletin_domain.sql` — crée `roles_attribues`, les index et politiques RLS, les gardes et RPC multi-espace, et ajoute `matieres.domaine`.

Elles sont nécessaires avant l'installation des fonctions de souscription et quota qui référencent `admin::app_role`. La migration enum est séparée de la migration qui utilise ces valeurs afin qu'elles soient validées entre deux transactions.

Les onze autres migrations candidates, par ordre de version :
- `20261231094956_revoke_non_dml_table_privileges`
- `20261231095418_add_fk_indexes_after_inventory`
- `20261231100906_saas_school_plans_3_6_12`
- `20261231101312_quota_rpc_school_admin_roles`
- `20261231104539_opt_gateway_checkout_intents_and_webhooks`
- `20261231104919_opt_checkout_single_pending_refunds_and_replay`
- `20261231104933_fix_opt_gateway_checkout_safety`
- `20261231105418_opt_refund_manual_review_no_auto_cancel`
- `20261231105631_opt_checkout_quarantine_uncertain_provider_response`

La PR #8 comprend également les sources des quatre Edge Functions et du helper HMAC :
- `quota-gate` — JWT Supabase requis ;
- `saas-catalog` — JWT Supabase requis ;
- `saas-checkout` — JWT Supabase requis ;
- `saas-opt-webhook` — JWT Supabase désactivé, signature HMAC requise.

Le workflow de vérification Deno/test/build/scan est versionné dans cette branche. Les fonctions ne se déploient pas par ce workflow.

## Ordre de validation requis

1. Lire les logs complets de la Supabase Preview liée à `main` ; elle est toujours `MIGRATIONS_FAILED`.
2. Réparer la cause du replay et revalider l'historique avant d'appliquer des migrations candidates.
3. Exécuter les deux migrations rôles/espaces dans une Preview réparée ; vérifier enum, triggers, backfill des rôles existants, RLS de `roles_attribues` et fonctions multi-espace.
4. Appliquer ensuite les migrations de privilèges/index, SaaS 3/6/12, RPC quota et OPT checkout dans l'ordre de version.
5. Tester les seuils de plan, les comptes multi-rôles, les deux rôles Préfet/DA, le refus Parent et les scopes multi-tenant.
6. Tester le checkout uniquement avec une clé `sk_test_` et un secret `whsec_` du compte marchand de test. Sans secrets, les handlers doivent rester fail-closed (503) et aucune requête externe ne doit être tentée.
7. Tester les signatures HMAC, l'idempotence, le montant, la devise, la référence, les remboursements et la quarantaine de réponses incertaines. Une redirection navigateur ne confirme jamais un paiement.
8. Tester les RLS et le retour arrière ; vérifier les logs Preview et les tables de facturation.
9. Faire revue technique et sécurité, sauvegarde, puis Go/No-Go explicite avant tout déploiement Production.

## Garde-fous

- PR #8 reste en brouillon et non fusionnée.
- Les 13 migrations candidates ne sont pas enregistrées dans le journal Production.
- Les trois nouvelles Edge Functions `saas-catalog`, `saas-checkout`, `saas-opt-webhook` ne sont pas déployées en Production ; l'ancienne `quota-gate` v1 reste inchangée.
- Aucun secret OPT Gateway, aucune clé API privée et aucun paiement réel/test externe n'ont été utilisés par ce chantier.
- Le plan Supabase Production reste inchangé ; aucune montée de gamme ou branche payante n'a été demandée.
