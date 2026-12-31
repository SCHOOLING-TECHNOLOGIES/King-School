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
- Supabase Security Lab (`rwlauafxswyuxwortzeo`) : projet actif, **2 Edge Functions actives** (`quota-gate` v3 et `saas-catalog` v3, toutes deux `verify_jwt=true`). Les 87 appels `createServerFn` historiques restent à migrer par domaines ; ces deux fonctions constituent deux tranches ciblées, pas la migration complète du backend.
- La liste des tables contient 35 tables dans le Lab et 30 en Production. Le Lab dispose de cinq tables supplémentaires : `roles_attribues`, `documents_eleves`, `demandes_inscription`, `acces_resultats` et `tentatives_publiques`. Elles ne sont pas à appliquer en Production sans revue dédiée et approbation explicite.
- La branche Supabase liée `main` du projet Production demeure `MIGRATIONS_FAILED`.
- Le projet Vercel `king-school-frontend` utilise encore le framework `tanstack-start-lovable` et produit des déploiements `LAMBDAS`. Le dernier déploiement contrôlé est un build Production lié au commit `961b33a6c9a20aa7a1c65d0de5ba80daa8b35c16` ; les previews sont désactivées et la commande Ignored Build Step `exit 0` a été configurée pour ignorer les prochains builds Git. Aucun autre build Vercel ne doit être lancé avant la séparation du front.
- Dans Vercel, `SUPABASE_URL` et `SUPABASE_PUBLISHABLE_KEY` sont ciblées Development seulement ; les variables publiques `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` sont ciblées Preview seulement. Aucune clé `service_role` n'est configurée dans Vercel.
- Le workflow HTTP Playwright est présent. Les runs #54, #59, #60, #61 et #62 ont échoué au précontrôle du seul secret GitHub `SUPABASE_SERVICE_ROLE_KEY`, avant checkout, installation, démarrage serveur ou tests. Aucun handler HTTP n'a été appelé. Le workflow push est maintenant filtré sur les changements inscription/auth/Storage ; les changements SaaS ne le relancent plus.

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


### `saas-catalog`

- Source : `supabase/functions/saas-catalog/index.ts`.
- Déployée au Security Lab : `ACTIVE`, version 3, `verify_jwt=true`, SHA `bd4395189dfdccf2b68443e9d54c77daf80ee03c54b906333d5c08d6a20c4553`.
- Vérifie le JWT auprès de Supabase Auth, le profil actif, l'établissement actif et un rôle `dir` (Préfet) ou `admin` (DA) dans le même établissement.
- Compte côté serveur les élèves non archivés (`students.archive=false`) avec `count=exact`. Le navigateur n'envoie jamais son effectif pour choisir une tranche.
- Pour 1 élève actif ou plus, appelle `ks3_resolve_school_plan` et retourne le tarif de la période 3/6/12. Pour zéro élève actif, retourne `pricing_available=false` et aucun plan : aucune formule Essentielle artificielle n'est attribuée.
- Retourne `target_payment_provider=opt_gateway`, `checkout_started=false`, `payment_initiated=false`. Il s'agit d'un aperçu tarifaire seulement : aucun checkout, abonnement ou paiement n'est créé.
- Le code client est isolé dans `src/lib/saas-catalog.ts` avec `createClientOnlyFn` et import dynamique du client Supabase. Le composant `AbonnementPanel` interroge directement l'Edge Function après hydratation ; il n'ajoute pas de nouveau `createServerFn` pour ce parcours.
- Le menu « Abonnement » est disponible pour `dir` et `admin`. Le Parent n'a ni abonnement ni contribution numérique.
- Limite de validation : le code est passé Deno/tests/build et la version déployée a été relue, mais aucun appel HTTP authentifié avec un compte de test n'est encore déclaré réussi. Les origines CORS par défaut restent localhost jusqu'à stabilisation du domaine front-only.

### `quota-gate`

Le code est présent dans `supabase/functions/quota-gate/index.ts` et a été déployé dans le Security Lab le 31 décembre 2026 : statut `ACTIVE`, version 3, `verify_jwt=true`, SHA du bundle `7531bd713777567aeebae26bf26c869fdcf232c5132735bf01631d9bf1b9659`. La version déployée a été relue via Supabase et correspond au fichier GitHub.

La RPC `public.ks3_consume_quota(text,uuid,uuid,text,integer)` existe dans le Lab et en Production. Elle est `SECURITY DEFINER`, propriétaire `postgres`, et `EXECUTE` n'est accordé qu'à `service_role` ; les rôles `anon` et `authenticated` ne peuvent pas l'exécuter directement. Le handler valide le JWT via Auth, extrait l'identifiant utilisateur depuis le token et n'accepte pas un propriétaire arbitraire transmis par le client. Il n'accepte plus que l'audience école, vérifie compte actif + école active + rôle `dir` (Préfet) ou `admin` (DA), et refuse le Parent. Le quota est agrégé au niveau de l'école ; le titulaire réel de l'abonnement est conservé lorsqu'un abonnement existe.

Le CORS actuel conserve uniquement les origines locales `http://localhost:3000` et `http://localhost:5173` par défaut. Avant toute connexion depuis un front-end déployé, définir `KS_ALLOWED_ORIGINS` avec l'origine exacte du front stable. Le déploiement Lab n'implique aucun déploiement Production.

### `saas-catalog`

Le code est présent dans `supabase/functions/saas-catalog/index.ts` et a été déployé dans le Security Lab : statut `ACTIVE`, version 3, `verify_jwt=true`, SHA du bundle `bd4395189dfdccf2b68443e9d54c77daf80ee03c54b906333d5c08d6a20c4553`. Le code déployé a été relu et correspond exactement au fichier GitHub.

La fonction vérifie le JWT avec Supabase Auth, l'état actif du profil, le rôle `dir` ou `admin` rattaché à l'établissement demandé et l'état actif de l'école. Elle compte côté serveur les lignes `students.archive=false`, résout le plan et la périodicité via `ks3_resolve_school_plan`, et renvoie le tarif. Elle ne crée ni souscription, ni checkout, ni transaction de paiement. Le test SQL confirme que `students.archive` existe et que la requête de comptage est compatible avec le schéma Lab actuel.

Le front utilise `src/lib/saas-catalog.ts` et `src/components/saas/abonnement-panel.tsx`. Le panneau transmet seulement l'identifiant de l'école active issu du contexte authentifié ; l'Edge Function revalide JWT, profil actif, école active et rôle Préfet/DA. Le cache React Query est scindé par établissement. La sélection arbitraire via `user_roles.maybeSingle()` a été retirée du client. CI #157 et #160 sont SUCCESS. Aucun test HTTP authentifié complet n'est encore déclaré réussi.

### `flexmobile-webhook`

Le code versionné est un endpoint de retrait (`410 FLEXMOBILE_RETIRED`). Il ne traite aucun paiement ni webhook. Ne pas le présenter comme un webhook actif et ne pas le déployer comme intégration de paiement.

## Ordre de migration recommandé

1. **Socle d'identité et d'autorisation** : extraire les contrôles partagés de `comptes.server.ts` dans un module Edge réutilisable. Chaque requête doit valider le JWT auprès de Supabase Auth, puis recalculer rôle actif, établissement actif et droits côté serveur. Le tenant transmis par le navigateur ne doit jamais être considéré comme autoritatif.
2. **Inscription et accès public aux résultats** : migrer dépôt, suivi, traitement, acceptation/refus et lookup public. Conserver rate limiting, empreinte non réversible, facteurs de suivi, isolation tenant, limites d'essais et nettoyage Storage. Aucun SELECT public direct sur les tables sensibles.
3. **Dossiers, photos, documents et PDF** : migrer les opérations privilégiées Storage et génération PDF ; imposer les chemins tenant, URLs signées à durée limitée et contrôle de rôle à chaque lecture/écriture/suppression.
4. **Scolarité, classes, élèves et espaces Parent** : migrer les opérations liées aux rôles et aux liens Parent-enfant ; vérifier révocation, bascule d'espace et isolation multi-écoles.
5. **Évaluations, notes, bulletins et vie scolaire** : migrer en préservant les règles de publication et les scopes professeur/discipline/Parent.
6. **Finances, horaires, convocations et Ministère** : migrer domaine par domaine avec contrats request/response versionnés.
7. **Assistant et SaaS/quota** : `quota-gate` et `saas-catalog` sont deux fonctions actives dans le Lab. Le catalogue est déjà appelé directement depuis le navigateur ; tester le parcours avec un JWT de compte Préfet et un compte DA synthétiques, puis achever la matrice capacités/fair-use interne et le checkout OPT sandbox sans encaisser de paiement réel. Ne pas réactiver les paiements FlexMobile retirés.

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

- CI de vérification #104–#136 : les runs terminés sur les commits correspondants sont SUCCESS, y compris #132, #133, #134, #135 et #136. Le contrôle Deno de quota-gate, les tests, le build et le scan des assets navigateur sont verts.
- E2E HTTP #54, #59, #60, #61 et #62 : FAILURE au précontrôle de `SUPABASE_SERVICE_ROLE_KEY`. Checkout, installation, démarrage serveur et parcours restent SKIPPED ; aucun handler HTTP d'inscription/Storage n'a été appelé. Le workflow est désormais filtré sur les fichiers réellement liés à l'inscription, à l'authentification et au Storage, pas sur tout `src/**`.
- `quota-gate` et `saas-catalog` sont actives dans le Security Lab en version 3, JWT requis ; les sources servies correspondent aux fichiers GitHub. Le test transactionnel de la RPC quota est passé puis annulé ; le parcours HTTP Edge authentifié reste en attente du secret GitHub.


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


## Intégration du catalogue SaaS côté front — 31 décembre 2026

- Client dédié : `src/lib/saas-catalog.ts`, créé avec `createClientOnlyFn` et import dynamique de `@/integrations/supabase/client`. Aucun module `*.server.ts`, aucune clé administrative et aucun nouveau handler Vercel ne sont appelés par ce parcours.
- `AbonnementPanel` attend l'hydratation navigateur puis appelle `obtenirCatalogueSaasEcole()`. Il affiche l'effectif actif retourné par Supabase et la formule/période correspondante ; aucun bouton de simulation, aucune souscription ou paiement.
- Le menu `abonnement` est accordé aux rôles `dir` (Préfet) et `admin` (DA). L'entrée « Contribution numérique » a été retirée du menu Préfet, DA et Parent.
- Zéro élève actif : l'écran demande d'enregistrer au moins un élève actif ; aucun tarif minimum n'est inventé.
- CI #155, #157, #158, #159, #160, #161, #162 et #163 : SUCCESS sur les commits correspondants. CI #160 valide le code catalogue client-only/multi-espace ; #163 valide les mises à jour documentaires finales. Deno, 106 tests, build et scan assets navigateur verts.
- Aucun test HTTP authentifié de l'Edge Function par navigateur ; les secrets et identités de recette sont encore à configurer côté environnement GitHub.


## Intégration UI du catalogue — 31 décembre 2026

- Le composant `AbonnementPanel` appelle le module client-only `src/lib/saas-catalog.ts`.
- L'école active vient du contexte d'espace authentifié ; elle est passée comme simple scope demandé à l'Edge Function.
- L'ancienne lecture directe de `user_roles.maybeSingle()` et `profiles.maybeSingle()` a été retirée du navigateur : elle était incompatible avec les comptes multi-rôles/multi-écoles. Le backend revalide le JWT, le profil actif, le rôle `dir/admin` et l'école active.
- Le cache React Query est désormais indexé par l'ID d'établissement pour éviter de réutiliser un tarif entre espaces.
- Trois appels de catalogue (3, 6 et 12 mois) fournissent les trois périodicités. Aucun bouton ou flux de paiement n'est activé.
- Correctif multi-espace validé par CI #157 puis confirmé par #160 ; les mises à jour de documentation suivantes sont également vertes (#161–#163).


## Dernier contrôle multi-espace — 31 décembre 2026

- Le contexte du compte expose un établissement actif et une liste d'espaces attribués ; le composant transmet seulement l'ID de l'établissement actif sélectionné.
- Le module navigateur `src/lib/saas-catalog.ts` est protégé par `createClientOnlyFn` et utilise `supabase.functions.invoke("saas-catalog")`. Il ne sélectionne plus arbitrairement un seul rôle via `user_roles.maybeSingle()`.
- L'Edge Function vérifie côté serveur que le JWT, le profil, l'établissement et le rôle Préfet/DA sont actifs et cohérents dans le scope demandé.
- CI #160 et #163 SUCCESS ; Deno des deux Edge Functions, 106 tests, build et scan des assets navigateur sont verts.
- L'appel Edge Function avec un JWT synthétique réel n'a pas encore été exécuté ; ne pas confondre CI build ou tests SQL avec une recette HTTP authentifiée.
