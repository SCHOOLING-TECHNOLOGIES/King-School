# Instructions Copilot — KIN SCHOOL

- Avant toute tâche, lire `AGENTS.md`, `BUSINESS_RULES.md`, `roadmap.md` et `docs/COPILOT_PASSATION_PHASES_6_7.md`.
- La passation rapporte un désaccord de numérotation des phases. Auditer et clarifier les objectifs avec le responsable avant d’implémenter un périmètre ambigu.
- Ne jamais lire, demander, afficher ou committer des secrets. Ne jamais ajouter de clés API, mots de passe, jetons, `.env` ou `SUPABASE_SERVICE_ROLE_KEY` aux fichiers.
- Ne pas insérer de faux utilisateurs/données dans Supabase actif. Les essais de rôles et RLS se font avec des fixtures en local ou dans une base isolée.
- Toute évolution PostgreSQL doit être une nouvelle migration versionnée, revue avant application; contrôler les politiques RLS et droits effectifs.
- Préserver le dépôt de l’organisation `SCHOOLING-TECHNOLOGIES/Kin-School`, la branche distante unique `main`, l’historique et les changements locaux. Aucun push forcé ni création de branche distante.
- Ne pas modifier Supabase actif ni publier/déployer sans autorisation explicite du propriétaire.
- Exécuter les tests et la compilation définis dans le projet; rapporter précisément les vérifications réellement effectuées et leurs limites.
