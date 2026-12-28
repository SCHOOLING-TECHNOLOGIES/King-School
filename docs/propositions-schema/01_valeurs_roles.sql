-- PROPOSITION : non appliquée à Supabase. À exécuter seule : PostgreSQL refuse d'utiliser
-- une nouvelle valeur d'enum dans la transaction qui la crée.
alter type public.app_role add value if not exists 'admin';
alter type public.app_role add value if not exists 'minedu_admin';
