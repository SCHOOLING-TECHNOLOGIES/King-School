-- Rôles manquants déjà utilisés par le code de KING SCHOOL.
-- Valeurs ajoutées dans une migration séparée pour éviter d'utiliser une nouvelle valeur d'enum
-- dans la transaction qui la crée.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'admin';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'minedu_admin';
