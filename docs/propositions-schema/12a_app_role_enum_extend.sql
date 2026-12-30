-- Préparation de la migration multi-espaces Parent.
-- À appliquer et COMMITTER séparément de 12b : PostgreSQL ne permet pas toujours
-- d'utiliser une valeur d'ENUM nouvellement ajoutée dans la même transaction.
-- Vérifié dans le projet King School Security Lab uniquement le 30/12/2026.
-- Ne pas appliquer à la production sans sauvegarde, revue et approbation explicite.

ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'admin';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'minedu_admin';
