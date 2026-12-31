# KING SCHOOL — dossier de reprise Codex

Date de référence : 31 décembre 2026
Dépôt : https://github.com/SCHOOLING-TECHNOLOGIES/King-School
Branche incluse dans cette archive : `security/fixes-nonintegrations-2026-12-29`
Commit inclus : `6811e95e73a2ad6d58864a92871968fa3ee0202c`

## Mission de Codex

Tu reprends une application existante. Tu dois d'abord lire les instructions du dépôt et établir l'état réel du code avant de proposer ou d'effectuer une modification.

Ordre de lecture obligatoire :
1. `AGENTS.md`
2. `README.md`
3. `BUSINESS_RULES.md`
4. `CODEX_HANDOFF/01_ETAT_TECHNIQUE_ET_DECISIONS.md`
5. `CODEX_HANDOFF/02_PLAN_DE_REPRISE.md`
6. `docs/ARCHITECTURE_DEPLOIEMENT_FRONT_BACK_2026-12-31.md`
7. `docs/ARCHITECTURE_BACKEND_MIGRATION_INVENTORY_2026-12-31.md`
8. Les fichiers du parcours inscriptions indiqués dans le plan.

## Règles non négociables

- Ne jamais supposer qu'un travail est terminé parce qu'un document le dit : vérifier le code, les migrations, les workflows et les environnements.
- Ne jamais fusionner PR #6 ou PR #8 sans autorisation explicite du propriétaire.
- Ne jamais modifier Supabase Production, y exécuter des migrations, y créer des données de test ou y déployer une fonction.
- Supabase Security Lab est l'environnement de test ; ne pas y utiliser de données personnelles réelles.
- Vercel est destiné au front-end uniquement. Aucun backend métier, route serveur TanStack, handler ou fonction serveur ne doit être déployé sur Vercel.
- Supabase porte PostgreSQL, RLS, Storage, Edge Functions et API backend.
- GitHub conserve l'intégralité du code source, y compris les éléments backend.
- Le choix de l'hébergement complet de l'application est différé.
- Ne jamais exposer, copier dans les logs, committer ou demander dans le chat des clés privées, tokens, mots de passe ou secrets. Ne jamais inclure `.env` réel dans une archive.
- Ne jamais ajouter une clé `service_role` à Vercel ou à une variable `VITE_*`. Secret côté serveur uniquement, dans l'environnement approprié.
- Ne pas désactiver RLS pour faire passer un test. Ne pas ajouter de policy permissive pour contourner un problème d'accès.
- Ne pas fabriquer de résultats de tests. Séparer tests statiques, tests unitaires, tests HTTP et recette navigateur réelle.
- Avant toute modification, examiner les fichiers concernés, leurs appelants, les schémas SQL, les policies RLS, les tests et les dépendances.
- Après chaque tranche, exécuter les tests disponibles, examiner le diff, puis documenter l'état. Ne jamais déclarer terminé sans preuve.

## Façon de travailler attendue

1. Fournir un audit de reprise concis avec les faits vérifiés, les incertitudes et les blocages.
2. Établir un plan par petites tranches indépendantes.
3. Commencer par la tranche la moins risquée ; pas de refonte globale.
4. Pour chaque modification : expliquer l'objectif, les fichiers touchés, les risques, les tests et le résultat.
5. Préserver les changements existants de la branche et ne pas écraser le travail antérieur.
6. Si une information d'environnement manque, demander l'action précise au propriétaire ; ne jamais deviner une clé ou un paramètre.

Cette archive contient le code source suivi par Git sur le commit indiqué. Elle ne contient ni l'historique Git complet, ni les secrets, ni l'état vivant de la base Supabase, ni les paramètres privés de Vercel ou GitHub. Pour travailler sur l'historique et les branches, connecter Codex au dépôt GitHub.
