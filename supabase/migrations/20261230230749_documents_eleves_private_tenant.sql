-- Private server-managed student documents.
-- This table is accessed only by authenticated TanStack server handlers using supabaseAdmin.
-- No direct Data API access is granted to anon/authenticated.

CREATE TABLE public.documents_eleves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  etablissement_id uuid NOT NULL
    REFERENCES public.etablissements(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  classe_id uuid NOT NULL,
  annee_scolaire text NOT NULL
    CHECK (char_length(btrim(annee_scolaire)) BETWEEN 4 AND 20),
  type text NOT NULL
    CHECK (type IN ('fiche', 'bulletin')),
  chemin text NOT NULL
    CHECK (
      char_length(chemin) BETWEEN 1 AND 1024
      AND left(chemin, char_length(etablissement_id::text) + 1) = etablissement_id::text || '/'
      AND chemin !~ '(^/|//|(^|/)\.{1,2}(/|$))'
      AND position(E'\\' in chemin) = 0
      AND chemin ~ '^[A-Za-z0-9_./-]+$'
    ),
  auteur_id uuid
    REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT documents_eleves_student_tenant_fkey
    FOREIGN KEY (student_id, etablissement_id)
    REFERENCES public.students(id, etablissement_id) ON DELETE CASCADE,
  CONSTRAINT documents_eleves_class_tenant_fkey
    FOREIGN KEY (classe_id, etablissement_id)
    REFERENCES public.classes(id, etablissement_id) ON DELETE RESTRICT,
  CONSTRAINT documents_eleves_unique_student_class_year_type
    UNIQUE (student_id, classe_id, annee_scolaire, type)
);

CREATE INDEX documents_eleves_etablissement_idx
  ON public.documents_eleves(etablissement_id);
CREATE INDEX documents_eleves_student_tenant_idx
  ON public.documents_eleves(student_id, etablissement_id);
CREATE INDEX documents_eleves_class_tenant_idx
  ON public.documents_eleves(classe_id, etablissement_id);
CREATE INDEX documents_eleves_auteur_idx
  ON public.documents_eleves(auteur_id) WHERE auteur_id IS NOT NULL;
CREATE INDEX documents_eleves_student_year_type_idx
  ON public.documents_eleves(student_id, annee_scolaire, type);

ALTER TABLE public.documents_eleves ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.documents_eleves FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.documents_eleves TO service_role;

NOTIFY pgrst, 'reload schema';
