-- Le code d'inscription et de dossier élève enregistre les renseignements détaillés ici.
-- Ajout non destructif : données JSON existantes conservées, valeur initiale vide.
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;

NOTIFY pgrst, 'reload schema';
