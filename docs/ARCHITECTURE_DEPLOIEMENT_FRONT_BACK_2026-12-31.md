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
- Les previews Vercel ont été désactivées temporairement afin de ne plus republier le runtime full-stack actuel avant la séparation. Aucune cible Production n'a été déployée.
- Les variables Vercel non préfixées `VITE_` (`SUPABASE_URL` et `SUPABASE_PUBLISHABLE_KEY`) sont restreintes à Development. Les variables publiques `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY` demeurent les seules prévues pour le futur front-end Preview.
- Le projet Supabase Security Lab Free contient le schéma de recette, ses règles RLS et son bucket privé. Lors du contrôle du 31 décembre, aucune Supabase Edge Function n'était encore déployée dans ce Lab.
- Les handlers applicatifs sont actuellement définis dans le dépôt sous forme de fonctions serveur TanStack (`createServerFn`) et de modules `*.server.ts`. Ils ne sont pas encore portés en Supabase Edge Functions.

## Garde-fous

1. Ne pas réactiver les previews Vercel tant que le build ne produit pas une application front-end sans handlers serveur.
2. Ne pas placer une clé `service_role` dans une variable `VITE_*`, un asset navigateur, une page HTML ou le dépôt.
3. Ne pas appliquer au projet Supabase Production une migration métier encore limitée au Security Lab.
4. Exécuter les tests HTTP depuis un runner CI/local dédié vers le Supabase Security Lab ; Vercel ne doit pas servir de backend de test.
5. Garder le backend et ses migrations versionnés dans GitHub, puis les déployer explicitement sur Supabase après revue et tests Lab.

## Étapes avant une preview front-end

1. Cartographier les appels `createServerFn` et séparer les responsabilités UI, accès aux données et opérations privilégiées.
2. Migrer les opérations serveur nécessaires vers Supabase Edge Functions ou un accès direct Supabase strictement protégé par RLS.
3. Adapter le navigateur à l'API Supabase publique et à ses réponses ; aucun secret serveur ne doit atteindre le client.
4. Construire un artefact front-end statique (ou vérifier explicitement qu'aucune Serverless Function n'est créée par le build Vercel).
5. Réactiver une preview Vercel et vérifier le type de déploiement, l'absence de handlers backend, les routes front-end et la connexion au Lab.
6. Reprendre la recette HTTP sur le Lab avec des identités et données synthétiques, puis nettoyer et vérifier les données de test.

## État E2E HTTP

Le runner Playwright existe dans `scripts/e2e-http-inscriptions.mjs`. Les workflows GitHub ont échoué au précontrôle parce que `SUPABASE_SERVICE_ROLE_KEY` manque dans l'environnement GitHub `king-school-lab-e2e`. Les handlers HTTP n'ont pas été appelés par ces runs. Aucun parcours HTTP authentifié ou Storage n'est donc déclaré réussi à ce stade.
