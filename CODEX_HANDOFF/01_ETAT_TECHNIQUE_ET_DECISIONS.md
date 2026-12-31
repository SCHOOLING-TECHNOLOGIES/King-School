# État technique et décisions — 31/12/2026

## Source exacte de l'archive

- Repository : `SCHOOLING-TECHNOLOGIES/King-School`
- Branche : `security/fixes-nonintegrations-2026-12-29`
- HEAD : `6811e95e73a2ad6d58864a92871968fa3ee0202c`
- PR #6 : ouverte, draft, cible `product/saas-pilot-2026-12-29`, HEAD identique.
- PR #8 : ouverte, draft, cible `main`, HEAD connu au contrôle : `6bade6e4772ba390396f5a7ec5cd903243bbca2a`.
- CI PR #6 : run #305 SUCCESS sur le HEAD archivé ; run #304 SUCCESS sur le commit précédent.
- CI PR #8 : run #296 SUCCESS sur son HEAD connu.
- Les PR ne sont pas fusionnées.

## Architecture décidée

- Front-end : Vercel seulement, après vérification stricte du périmètre frontend.
- Backend métier : Supabase (PostgreSQL, RLS, Storage, Edge Functions/API).
- Source complète : GitHub, y compris le backend.
- Hébergement complet : décision reportée.
- Supabase Free : ne pas upgrader.
- Aucun changement Production autorisé implicitement.

## Environnements connus au dernier audit

- Supabase Production project ref : `movysiygwvockkgxamof`.
- Supabase Security Lab project ref : `rwlauafxswyuxwortzeo`.
- Lab : 36 tables publiques lors du dernier contrôle ; 5 Edge Functions actives avant la nouvelle fonction inscriptions ; migration SQL inscriptions enregistrée.
- Production : 14 migrations lors du dernier contrôle ; seule la fonction legacy `quota-gate` v1 recensée. Ne pas modifier.
- Vercel : projet `king-school-frontend`, dernier déploiement Production observé en état READY avec type LAMBDAS et trois alias. Le projet n'est donc pas encore un déploiement frontend-only. Un garde-fou de build a été accepté par l'API ; aucune suppression d'alias ou rollback n'a été faite.
- GitHub Actions E2E : environnement `king-school-lab-e2e`. Le secret `SUPABASE_SERVICE_ROLE_KEY` manquait au dernier contrôle. Ne jamais demander de coller ce secret dans ChatGPT ou dans le dépôt.

## Migration backend — état

- Scan direct antérieur : 83 appels `createServerFn` dans 11 modules `src/lib/*.functions.ts`.
- Six modules partagés `.server.ts` recensés dans le document d'inventaire.
- Migration non terminée.
- Le parcours inscriptions contenait 8 handlers TanStack, mêlant logique métier, contrôle d'accès, Supabase admin, Storage privé, génération PDF et limitation IP.
- Le front appelait encore les fonctions TanStack dans `src/routes/inscription.tsx` et `src/components/inscriptions/inscriptions-panel.tsx`.

## Première tranche isolée ajoutée sur cette branche

- `supabase/functions/inscriptions-public/index.ts` : endpoint GET public lecture seule pour la liste des écoles ouvertes.
- `supabase/functions/_shared/inscriptions.ts` : normalisation des écoles/niveaux et contrôle d'origine.
- `supabase/functions/_shared/inscriptions.test.ts` : tests unitaires Deno.
- `scripts/check-inscriptions-public-edge.mjs` : smoke test HTTP du Lab (contrat JSON, CORS autorisé/refusé, POST refusé).
- `.github/workflows/verification.yml` : étapes Deno check/test et smoke test HTTP.

### État du déploiement Lab

Au dernier déploiement vérifié, `inscriptions-public` était ACTIVE v1 avec `verify_jwt=false`. Le bundle source avait été relu après déploiement. Cela prouve le déploiement, pas à lui seul la réussite de la recette HTTP.

### Ce qui n'est pas encore terminé

- Vérifier le résultat du run #305 sur le commit archivé.
- Confirmer que le smoke test HTTP Lab a effectivement réussi dans les logs CI.
- Configurer `KS_ALLOWED_ORIGINS` avec les origines réellement utilisées avant branchement navigateur ; le défaut actuel ne couvre que localhost.
- Brancher le front sur la nouvelle Edge Function et vérifier le contrat de données.
- Garder l'ancien handler tant que la nouvelle voie n'est pas testée de bout en bout.
- Migrer ensuite le dépôt/suivi des demandes publiques (validation, rate-limit IP, Storage, PDF, idempotence).
- Migrer enfin les handlers authentifiés Direction avec validation JWT + profil actif + rôle + établissement/tenant.
- La recette E2E complète des inscriptions reste bloquée tant que le secret GitHub requis n'est pas ajouté par le propriétaire dans l'environnement GitHub approprié.

## Règle de preuve

Un workflow vert ne prouve que les étapes qu'il a exécutées. Un test Deno n'est pas un test HTTP. Un test HTTP n'est pas une recette navigateur complète. Un déploiement ACTIVE ne prouve pas que le front l'utilise.
