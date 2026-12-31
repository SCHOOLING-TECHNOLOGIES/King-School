-- Additive schema fix required by the student dossier and enrolment server functions.
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;

NOTIFY pgrst, 'reload schema';
