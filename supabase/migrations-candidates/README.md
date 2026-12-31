# Migrations candidates non appliquées

Ce dossier n'est pas le répertoire actif des migrations Supabase. La CLI et les branches Preview n'exécutent que les fichiers de `supabase/migrations/`.

Le fichier `phase4_saas_rpc_unapplied_2026-12-13.sql` est conservé à titre d'archive de revue. Il provenait de l'ancien flux `main`, mais il ne figure pas dans l'historique des migrations Production consulté le 31 décembre 2026 et la fonction `public.ks3_consume_quota(...)` n'existe pas en Production. Il ne doit pas être appliqué sans une décision produit/sécurité distincte.
