# Inventaire de migration backend — 31 décembre 2026

## Décision d’architecture à respecter

- Vercel sert le front-end uniquement. Tant que le build TanStack Start contient des fonctions serveur, les previews restent désactivées.
- Supabase porte le backend exécuté : PostgreSQL, RLS, Storage privé et Edge Functions/API.
- GitHub conserve l'intégralité du code source, les migrations, les tests et les modules backend, y compris ceux qui ne sont pas encore migrés.
- Aucun déploiement full-stack Vercel, aucune fusion automatique et aucune migration Production ne sont autorisés par ce document.

Référence d'architecture : `docs/ARCHITECTURE_DEPLOIEMENT_FRONT_BACK_2026-12-31.md`.

## État vérifié

- Branche examinée : `security/fixes-nonintegrations-2026-12-29`.
- Le code applicatif utilise toujours TanStack Start `createServerFn` pour les handlers serveur.
- Le scan des 13 modules `*.functions.ts` a identifié **87 appels `createServerFn`**.
- Sept modules `*.server.ts` portent des dépendances serveur partagées.
- Supabase Security Lab (`rwlauafxswyuxwortzeo`) : projet actif, **1 Edge Function active** depuis le 31 décembre 2026 (`quota-gate`, version 1, `verify_jwt=true`). Les 87 handlers `createServerFn` TanStack restent à migrer par domaines ; `quota-gate` est une première fonction indépendante, pas la migration complète du backend.
- La liste des tables contient 35 tables dans le Lab et 30 en Production. Le Lab dispose de cinq tables supplémentaires : `roles_attribues`, `documents_eleves`, `demandes_inscription`, `acces_resultats` et `tentatives_publiques`. Elles ne sont pas à appliquer en Production sans revue dédiée et approbation explicite.
- La branche Supabase liée `main` du projet Production demeure `MIGRATIONS_FAILED`.
- Le projet Vercel `king-school-frontend` est `live: false`, framework `tanstack-start-lovable`. Les déploiements historiques contrôlés sont des previews (`target: null`), pas des déploiements Production. Le réglage de désactivation des previews a été soumis après le dernier déploiement observé ; aucun nouveau déploiement ne doit être créé avant la séparation du front.
- Dans Vercel, `SUPABASE_URL` et `SUPABASE_PUBLISHABLE_KEY` sont ciblées Development seulement ; les variables publiques `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` sont ciblées Preview seulement. Aucune clé `service_role` n'est configurée dans Vercel.
- Le workflow HTTP Playwright est présent. Les runs #26, #28, #29 et #31 ont échoué avant checkout/serveur/tests, au garde-fou de présence du seul secret GitHub `SUPABASE_SERVICE_ROLE_KEY`. Aucun handler HTTP n'a été appelé par ces runs. Les workflows de vérification générale #106 (PR #8) et #107 (PR #6) sont SUCCESS sur les têtes correspondantes.

## Inventaire des handlers TanStack

| Module | Appels `createServerFn` | Domaine principal |
|---|---:|---|
| `assistant.functions.ts` | 1 | Assistant métier |
| `bulletins.functions.ts` | 5 | Bulletins et documents de résultats |
| `comptes.functions.ts` | 13 | Comptes, rôles, espaces, authentification et administration |
| `convocations.functions.ts` | 4 | Convocations |
| `dossiers.functions.ts` | 6 | Dossiers élèves, fichiers et fiches |
| `finances.functions.ts` | 4 | Frais, ajustements et paiements saisis |
| `horaires.functions.ts` | 3 | Horaires |
| `inscriptions.functions.ts` | 9 | Demandes publiques, suivi, acceptation/refus et codes de résultats |
| `ministere.functions.ts` | 1 | Statistiques Ministère |
| `resultats.functions.ts` | 13 | Périodes, évaluations, notes et publication |
| `saas.functions.ts` | 3 | Mode produit et espace SaaS |
| `scolarite.functions.ts` | 11 | Élèves, classes, parents et mouvements |
| `vie-scolaire.functions.ts` | 14 | Appels, présences, incidents et consultation Parent |
| **Total** | **87** | |

Modules serveur partagés repérés : `comptes.server.ts`, `dossiers.server.ts`, `doublons.server.ts`, `paiements-provider.server.ts`, `pdf.server.ts`, `plafonds.server.ts` et `public.server.ts`.

## Dossiers Edge Functions déjà versionnés

### `quota-gate`

Le code est présent dans `supabase/functions/quota-gate/index.ts` et a été déployé dans le Security Lab le 31 décembre 2026 : statut `ACTIVE`, version 3, `verify_jwt=true`, SHA du bundle `7531bd713777567aeebae26bf26c869fdcf232c5132735bf01631d9bf1b9659`. La version déployée a été relue via Supabase et correspond au fichier GitHub.

La RPC `public.ks3_consume_quota(text,uuid,uuid,text,integer)` existe dans le Lab et en Production. Elle est `SECURITY DEFINER`, propriétaire `postgres`, et `EXECUTE` n'est accordé qu'à `service_role` ; les rôles `anon` et `authenticated` ne peuvent pas l'exécuter directement. Le handler valide le JWT via Auth, extrait l'identifiant utilisateur depuis le token et n'accepte pas un propriétaire arbitraire transmis par le client. Il n'accepte plus que `audience=school`, vérifie un compte actif, une école active et un rôle `dir` (Préfet) ou `admin` (DA), puis appelle la RPC par clé serveur. Le Parent est explicitement refusé. La clé administrative ne va jamais au navigateur. Aucun test d'appel métier authentifié de la fonction n'est toutefois déclaré réussi faute de jeton synthétique disponible dans le runner.

La configuration CORS actuelle conserve uniquement les origines locales `http://localhost:3000` et `http://localhost:5173` par défaut. Avant toute connexion depuis un front-end déployé, il faudra définir `KS_ALLOWED_ORIGINS` avec l'origine exacte du front, après stabilisation de son domaine. Le déploiement Lab n'implique aucun déploiement Production.

### `flexmobile-webhook`

Le code versionné est un endpoint de retrait (`410 FLEXMOBILE_RETIRED`). Il ne traite aucun paiement ni webhook. Ne pas le présenter comme un webhook actif et ne pas le déployer comme intégration de paiement.

## Ordre de migration recommandé

1. **Socle d'identité et d'autorisation** : extraire les contrôles partagés de `comptes.server.ts` dans un module Edge réutilisable. Chaque requête doit valider le JWT auprès de Supabase Auth, puis recalculer rôle actif, établissement actif et droits côté serveur. Le tenant transmis par le navigateur ne doit jamais être considéré comme autoritatif.
2. **Inscription et accès public aux résultats** : migrer dépôt, suivi, traitement, acceptation/refus et lookup public. Conserver rate limiting, empreinte non réversible, facteurs de suivi, isolation tenant, limites d'essais et nettoyage Storage. Aucun SELECT public direct sur les tables sensibles.
3. **Dossiers, photos, documents et PDF** : migrer les opérations privilégiées Storage et génération PDF ; imposer les chemins tenant, URLs signées à durée limitée et contrôle de rôle à chaque lecture/écriture/suppression.
4. **Scolarité, classes, élèves et espaces Parent** : migrer les opérations liées aux rôles et aux liens Parent-enfant ; vérifier révocation, bascule d'espace et isolation multi-écoles.
5. **Évaluations, notes, bulletins et vie scolaire** : migrer en préservant les règles de publication et les scopes professeur/discipline/Parent.
6. **Finances, horaires, convocations et Ministère** : migrer domaine par domaine avec contrats request/response versionnés.
7. **Assistant et SaaS/quota** : `quota-gate` est la première Edge Function active dans le Lab ; connecter le front-end au contrat API puis exécuter un test authentifié avec rôles/quotas synthétiques avant d'envisager un déploiement Production. Vérifier d'abord la décision produit ; ne pas réactiver les paiements FlexMobile retirés.

## Critères de clôture par tranche

- Handler client remplacé par un appel à l'API Supabase, sans logique métier sensible dans le navigateur.
- JWT obligatoire sauf endpoint public explicitement conçu avec contrôles propres (webhook vérifié par signature, accès public à facteurs multiples et rate limiting).
- Contrôle tenant/rôle dans la fonction et RLS cohérente en défense en profondeur.
- Aucun secret serveur dans les variables `VITE_*`, bundle, journaux ou dépôt.
- Tests unitaires et contrats API réussis ; E2E HTTP réel vers le Lab ; fixtures synthétiques nettoyées et absence de résidus vérifiée.
- Déploiement Lab contrôlé et lecture de la version déployée ; mise à jour des migrations, CI, PR et Trello.
- Une tranche n'est pas considérée terminée parce qu'un dossier Edge Function existe ou qu'une CI de build passe.

## Blocages qui ne peuvent pas être résolus par une modification de code seule

1. Le secret serveur du Lab `SUPABASE_SERVICE_ROLE_KEY` doit être ajouté par un administrateur à GitHub > Settings > Environments > `king-school-lab-e2e`. La connexion d'outils GitHub disponible ici ne permet pas de lire ou écrire les secrets Actions ; la clé ne doit pas être collée dans le chat ni commise dans Git.
2. Les droits par défaut gérés de `supabase_admin` nécessitent une revue propriétaire/provider.
3. La branche Supabase liée `main` doit être réparée et ses logs de replay examinés ; ne pas merger la PR #8 ou modifier Production pour contourner cet état.
4. Les migrations Lab-only doivent rester hors Production jusqu'à revue et approbation explicite.



## Correctif complémentaire Lab-only — privilèges de service_role (31 décembre 2026)

- Migration exécutée dans le projet Security Lab uniquement : `20261231094550_revoke_excess_service_role_privileges_lab_only`.
- Fichier canonique synchronisé : `supabase/migrations-lab/20261231094550_revoke_excess_service_role_privileges_lab_only.sql`. Son numéro correspond à la version inscrite dans `supabase_migrations.schema_migrations`.
- Sur `student_counters` et `ks3_flexmobile_webhook_receipts`, `service_role` a perdu `TRUNCATE`, `REFERENCES` et `TRIGGER). Les droits `SELECT/INSERT/UPDATE/DELETE` restent présents ; le script de migration vérifie ces deux conditions et échoue si elles ne sont pas respectées.
- Les deux tables appartiennent au rôle `postgres` et n'ont aucun trigger applicatif attaché au moment du contrôle.
- Vérification après migration : uniquement les quatre privilèges CRUD apparaissent pour `service_role` sur ces deux tables. Aucun droit anon/authenticated n'a été ajouté. Zéro changement en Production.
- Les default ACL provider-managed de `supabase_admin` restent un sujet séparé, à examiner avec le propriétaire/provider ; cette migration ajuste seulement les privilèges explicites de ces deux tables du Lab.

## Exécution E2E et CI après l’inventaire

- CI de vérification #104–#133 : les runs terminés correspondants ont été SUCCESS sur leurs commits ; #132 était encore en cours lors de la dernière lecture. #133 (PR #8) est SUCCESS ; le run #134 (PR #6) était queued après la dernière mise à jour du workflow.
- E2E HTTP #26, #28, #29, #31 et #54 : FAILURE au précontrôle de `SUPABASE_SERVICE_ROLE_KEY`. Checkout, installation, démarrage serveur et parcours restent SKIPPED ; aucun handler HTTP d'inscription/Storage n'a été appelé.
- `quota-gate` est active dans le Security Lab en version 3, JWT requis. La version a été relue après déploiement ; le parcours métier HTTP n'a pas encore été exécuté.


## Premier endpoint Supabase migré — 31 décembre 2026

- Edge Function `quota-gate` déployée au projet Security Lab (`rwlauafxswyuxwortzeo`) : `ACTIVE`, version 3, `verify_jwt=true`.
- Source de référence : `supabase/functions/quota-gate/index.ts` sur la branche PR #6.
- RPC `public.ks3_consume_quota` présente dans le Lab et Production ; exécution limitée à `service_role`, aucune exécution directe par `anon` ou `authenticated`.
- Les opérations de quota revalident l'identité Auth et les rôles côté fonction avant d'appeler la RPC. La clé administrative reste côté Edge Function et n'est jamais transmise au navigateur.
- CORS autorise par défaut uniquement localhost:3000/5173 ; renseigner `KS_ALLOWED_ORIGINS` lorsqu'une origine front-end stable existe.
- Aucun appel métier authentifié de quota n'a encore été exécuté : le test d'intégration doit être ajouté au runner Lab avec des identités et quotas synthétiques.
- `flexmobile-webhook` demeure un endpoint 410 de retrait, non déployé et non utilisé pour encaisser des paiements.


## Catalogue SaaS B2B école — 31 décembre 2026

- Migration Lab appliquée : `20261231100906_saas_school_plans_3_6_12`.
- 9 plans actifs et vérifiés : Essentielle 30/55/100 USD ; Pro 60/115/220 USD ; Premium 120/235/460 USD (3/6/12 mois).
- Seuils vérifiés : 600 → Essentielle ; 601 et 1 200 → Pro ; 1 201 → Premium.
- `ks3_resolve_school_plan(integer,smallint)` est SECURITY DEFINER et EXECUTE réservé à service_role.
- Tables abonnements, mappings de quota, quotas, usages, transactions et webhooks : zéro ligne après recette.
- Migration de la RPC `ks3_consume_quota` appliquée au Lab : `20261231101312_quota_rpc_school_admin_roles`. Seuls les rôles actifs `dir` (Préfet) et `admin` (DA) peuvent utiliser le quota de leur établissement ; Parent refusé ; EXECUTE limité à service_role.
- Test SQL transactionnel : Préfet autorisé (used=1), DA autorisé sur le même établissement (used=2), Parent rejeté ; ROLLBACK vérifié, zéro donnée temporaire et zéro rôle résiduel.
- Ces vérifications SQL n'équivalent pas à un test HTTP authentifié de la fonction Edge ; le secret GitHub Lab reste nécessaire.
- Les fichiers Production équivalents sont candidats dans PR #8 et ne sont pas appliqués à Production.
