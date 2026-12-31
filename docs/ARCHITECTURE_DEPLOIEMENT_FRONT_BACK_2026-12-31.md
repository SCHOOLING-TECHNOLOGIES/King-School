# Architecture de déploiement — front-end, backend et source de vérité

Date de décision : 31 décembre 2026

## Décision validée

- **Vercel : front-end uniquement.** Aucun handler métier, serveur TanStack, service administratif ou backend complet ne doit y être hébergé.
- **Supabase : backend d'exécution.** Base PostgreSQL, RLS, Storage privé et, lorsque nécessaire, Supabase Edge Functions/API.
- **GitHub : source de vérité du code.** Le dépôt conserve tout le code source, les migrations SQL, les tests, le squelette backend, la documentation et les workflows. Le fait que le backend reste dans GitHub ne signifie pas qu'il y soit exécuté en production.
- **Hébergement de l'application complète : reporté.** Aucun choix d'hébergement full-stack ne sera fait avant que le produit ait pris forme et que la séparation front/back soit vérifiée.

## État constaté le 31 décembre 2026

- Le dépôt `SCHOOLING-TECHNOLOGIES/King-School` est public et reste le dépôt de référence.
- Le projet Vercel `king-school-frontend` utilise actuellement le framework `tanstack-start-lovable`. Les déploiements contrôlés renvoyaient le type `LAMBDAS` : ils embarquaient donc un runtime serveur et ne respectaient pas encore la cible front-only.
- La redirection Vercel historique de `/` vers `/pilot3/application/index.html` a été retirée du dépôt ; la preview de vérification a alors servi la page d'accueil en HTTP 200.
- Les previews Vercel sont désactivées. Le 31 décembre, trois fichiers de migration SaaS ont été brièvement poussés par erreur sur `main`, puis supprimés de `main` et replacés dans les branches de PR #6 et #8. Le lien Git Vercel a déclenché plusieurs builds Production pendant cette fenêtre. Le dernier build contrôlé est `dpl_HJJFMUQWf1NbJnJBbi9kB6rVDPTz`, cible `production`, commit `961b33a6c9a20aa7a1c65d0de5ba80daa8b35c16`, type `LAMBDAS`. Le déploiement précédent du 28 décembre (`dpl_BWwsQi3TSQb8zGnUXqunmZz46iE7`) est également `LAMBDAS` ; aucun rollback vers un build front-only n'existe dans l'historique actuel.
- Pour stopper de nouveaux builds Git, la commande Vercel Ignored Build Step a été définie à `exit 0` (les builds dont cette commande retourne 0 sont ignorés) et les previews restent désactivées. L'API de lecture de projet ne renvoie pas ce champ dans son résumé ; la mise à jour a été acceptée par Vercel. Le site Production actuel n'a pas été suspendu et aucun rollback du trafic n'a été déclenché.
- Le plan Hobby refuse la politique avancée `deploymentPolicy` (erreur `pro_plan_required`) ; aucun upgrade n'a été demandé.
- Les variables Vercel non préfixées `VITE_` (`SUPABASE_URL` et `SUPABASE_PUBLISHABLE_KEY`) sont restreintes à Development. Les variables publiques `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` demeurent les seules prévues pour le futur front-end Preview.
- Le projet Supabase Security Lab Free contient le schéma de recette, ses règles RLS et son bucket privé. Deux Supabase Edge Functions y sont actives en version 3 (`quota-gate` et `saas-catalog`), toutes deux avec `verify_jwt=true`. `saas-catalog` calcule la grille tarifaire depuis l'effectif actif ; `quota-gate` protège les consommations de quota internes de l'école. La RPC `ks3_consume_quota` n'est exécutable directement que par `service_role`. Les autres handlers TanStack restent à migrer.
- La majorité des handlers applicatifs sont encore définis dans le dépôt sous forme de fonctions serveur TanStack (`createServerFn`) et de modules `*.server.ts` : l'inventaire recense 87 appels `createServerFn` dans 13 modules, plus sept modules `*.server.ts`. `quota-gate` et `saas-catalog` sont les premières fonctions migrées indépendamment. Les opérations d'inscription, scolarité, notes, bulletins, vie scolaire, Storage et PDF ne sont pas encore migrées en totalité.

## Garde-fous

1. Ne pas réactiver les previews Vercel tant que le build ne produit pas une application front-end sans handlers serveur.
2. Ne pas placer une clé `service_role` dans une variable `VITE_*`, un asset navigateur, une page HTML ou le dépôt.
3. Ne pas appliquer au projet Supabase Production une migration métier encore limitée au Security Lab.
4. Exécuter les tests HTTP depuis un runner CI/local dédié vers le Supabase Security Lab ; Vercel ne doit pas servir de backend de test.
5. Garder le backend et ses migrations versionnés dans GitHub, puis les déployer explicitement sur Supabase après revue et tests Lab.

## Étapes avant une preview front-end

1. Cartographier les appels `createServerFn` et séparer les responsabilités UI, accès aux données et opérations privilégiées.
2. Poursuivre la migration domaine par domaine. `quota-gate` et `saas-catalog` sont actives au Lab ; les prochains domaines prioritaires sont identité/autorisation, inscriptions/résultats publics, Storage/dossiers et bulletins Parent. Tout accès direct Supabase doit être strictement protégé par RLS.
3. Adapter le navigateur à l'API Supabase publique et à ses réponses ; aucun secret serveur ne doit atteindre le client.
4. Construire un artefact front-end statique (ou vérifier explicitement qu'aucune Serverless Function n'est créée par le build Vercel).
5. Réactiver une preview Vercel et vérifier le type de déploiement, l'absence de handlers backend, les routes front-end et la connexion au Lab.
6. Définir `KS_ALLOWED_ORIGINS` pour le domaine du futur front (actuellement CORS `quota-gate` ne permet que localhost), puis reprendre la recette HTTP sur le Lab avec des identités et données synthétiques, vérifier le chemin de consommation quota et nettoyer les données de test.

## État E2E HTTP

Le runner Playwright existe dans `scripts/e2e-http-inscriptions.mjs`. Les runs #54, #59, #60, #61 et #62 ont échoué au précontrôle parce que `SUPABASE_SERVICE_ROLE_KEY` manque dans l'environnement GitHub `king-school-lab-e2e`. Les handlers HTTP n'ont pas été appelés par ces runs. Le workflow est désormais limité aux changements inscription, authentification et Storage. Aucun parcours HTTP authentifié ou Storage n'est donc déclaré réussi à ce stade.


## Première fonction backend migrée — 31 décembre 2026

- `quota-gate` (v3) et `saas-catalog` (v3) sont déployées et actives dans Supabase Security Lab (JWT obligatoire). Les sources de vérité restent GitHub : `supabase/functions/quota-gate/index.ts` et `supabase/functions/saas-catalog/index.ts`.
- La RPC `ks3_consume_quota` existe dans les deux projets Supabase. Son droit EXECUTE est limité à `service_role`; ni `anon` ni `authenticated` n'ont d'exécution directe.
- La fonction valide le jeton utilisateur via Auth et recontrôle Parent/Direction + établissement avant d'appeler le service de quota.
- L'origine CORS reste locale par défaut (`localhost:3000`, `localhost:5173`). L'origine exacte du front devra être ajoutée à `KS_ALLOWED_ORIGINS` quand le domaine front-only sera stabilisé.
- Le déploiement concerne uniquement le Security Lab ; aucune fonction Edge n'a été déployée en Production.

## Situation Vercel — correction du 31 décembre 2026

- La cible actuelle du projet Git Vercel reste le framework `tanstack-start-lovable` et produit des déploiements `LAMBDAS`. Cela n'est pas conforme à l'architecture front-only.
- Le plus récent déploiement contrôlé : `dpl_HJJFMUQWf1NbJnJBbi9kB6rVDPTz`, target `production`, commit `961b33a6c9a20aa7a1c65d0de5ba80daa8b35c16`, type `LAMBDAS`. Les trois alias `king-school-frontend*.vercel.app` lui sont attachés.
- Le déploiement Production antérieur du 28 décembre `dpl_BWwsQi3TSQb8zGnUXqunmZz46iE7` est lui aussi type `LAMBDAS`. Aucun déploiement antérieur de type static/front-only n'a été retrouvé.
- Vercel Ignored Build Step : commande `exit 0` configurée pour ignorer les prochains builds Git ; previews désactivées. Le résumé API ne reflète pas le champ Ignored Build Step mais l'update a renvoyé succès.
- La politique avancée de sources de déploiement n'est pas disponible avec le plan Hobby (403 `pro_plan_required`). Aucun passage à Pro effectué.
- Le site existant est laissé en place pour ne pas couper le service. Aucun rollback ni pause Production sans validation explicite. La séparation SPA/front statique doit être construite avant toute réactivation de Vercel.


## Catalogue SaaS côté interface — 31 décembre 2026

- L'écran `AbonnementPanel` est disponible pour les rôles actifs Préfet (`dir`) et Directeur administratif (`admin`).
- Il lit les neuf plans en appelant `saas-catalog` pour les périodes 3, 6 et 12 mois ; l'effectif est compté côté Edge Function, jamais fourni par le navigateur.
- Le correctif multi-espace passe l'ID de l'établissement actif (`compte.etablissement.id`) à `AbonnementPanel`, scinde la clé React Query par école et retire toute sélection arbitraire via `user_roles.maybeSingle()` côté navigateur. L'Edge Function revalide elle-même JWT, profil actif, école active et rôle `dir/admin`.
- Le module client `src/lib/saas-catalog.ts` utilise `createClientOnlyFn`, importe dynamiquement le client Supabase et attend l'hydratation dans le panneau. Aucun nouveau handler métier TanStack n'est ajouté pour cette lecture.
- Pour zéro élève actif, aucun plan tarifaire n'est renvoyé ; l'interface invite à inscrire au moins un élève actif. Parent ne voit ni abonnement ni contribution numérique.
- Paiement en ligne fermé : aucun abonnement ni transaction créé, OPT Gateway reste la cible après validation officielle du barème marchand.
- CI #155, #157, #158, #159, #160, #161, #162 et #163 sont SUCCESS sur leurs commits correspondants ; #160 valide le dernier correctif multi-espace (tests, build et scan des assets), #163 valide les documents finaux.
