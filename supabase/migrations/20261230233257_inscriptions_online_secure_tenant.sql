-- Private online registration requests and per-student result access.
-- Server-only access: authenticated public visitors use validated server functions;
-- no anon/authenticated table grants or RLS policies are created.

ALTER TABLE public.etablissements
  ADD COLUMN inscriptions_ouvertes boolean NOT NULL DEFAULT false,
  ADD COLUMN resultats_en_ligne boolean NOT NULL DEFAULT false;

CREATE TABLE public.demandes_inscription (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  etablissement_id uuid NOT NULL REFERENCES public.etablissements(id) ON DELETE CASCADE,
  annee_scolaire text NOT NULL CHECK (char_length(btrim(annee_scolaire)) BETWEEN 4 AND 20),
  empreinte text NOT NULL UNIQUE CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  identite text NOT NULL CHECK (char_length(btrim(identite)) BETWEEN 4 AND 260),
  niveau text NOT NULL CHECK (char_length(btrim(niveau)) BETWEEN 2 AND 40),
  nom text NOT NULL CHECK (char_length(btrim(nom)) BETWEEN 2 AND 80),
  postnom text NOT NULL DEFAULT '' CHECK (char_length(postnom) <= 80),
  prenom text NOT NULL CHECK (char_length(btrim(prenom)) BETWEEN 2 AND 80),
  sexe text NOT NULL CHECK (sexe IN ('F', 'M')),
  date_naissance date NOT NULL,
  lieu_naissance text NOT NULL CHECK (char_length(btrim(lieu_naissance)) BETWEEN 2 AND 80),
  adresse text NOT NULL CHECK (char_length(btrim(adresse)) BETWEEN 2 AND 240),
  ecole_provenance text NOT NULL DEFAULT '' CHECK (char_length(ecole_provenance) <= 120),
  responsable_nom text NOT NULL CHECK (char_length(btrim(responsable_nom)) BETWEEN 2 AND 120),
  responsable_lien text NOT NULL CHECK (responsable_lien IN ('Père', 'Mère', 'Tuteur ou tutrice')),
  responsable_telephone text NOT NULL CHECK (responsable_telephone ~ '^\\+[0-9]{8,15}$'),
  details jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(details) = 'object' AND pg_column_size(details) < 16000),
  photo_chemin text
    CHECK (
      photo_chemin IS NULL OR (
        char_length(photo_chemin) BETWEEN 1 AND 1024
        AND left(photo_chemin, char_length(etablissement_id::text) + 1) = etablissement_id::text || '/'
        AND photo_chemin !~ '(^/|//|(^|/)\\.{1,2}(/|$))'
        AND position(chr(92) IN photo_chemin) = 0
        AND photo_chemin ~ '^[A-Za-z0-9_./-]+$'
      )
    ),
  statut text NOT NULL DEFAULT 'en_attente'
    CHECK (statut IN ('en_attente', 'acceptee', 'refusee')),
  motif_refus text NOT NULL DEFAULT '' CHECK (char_length(motif_refus) <= 240),
  student_id uuid,
  traite_par uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  traite_le timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT demandes_inscription_student_tenant_fkey
    FOREIGN KEY (student_id, etablissement_id)
    REFERENCES public.students(id, etablissement_id)
    ON DELETE SET NULL (student_id),
  CONSTRAINT demandes_inscription_refus_motif_check
    CHECK (statut <> 'refusee' OR btrim(motif_refus) <> '')
);

CREATE INDEX demandes_ecole_statut_idx
  ON public.demandes_inscription(etablissement_id, statut, created_at DESC);
CREATE INDEX demandes_eleve_idx
  ON public.demandes_inscription(student_id)
  WHERE student_id IS NOT NULL;
CREATE UNIQUE INDEX demandes_une_en_attente_idx
  ON public.demandes_inscription(etablissement_id, identite, date_naissance)
  WHERE statut = 'en_attente';

CREATE TABLE public.acces_resultats (
  student_id uuid PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
  empreinte text NOT NULL UNIQUE CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.tentatives_publiques (
  cle text PRIMARY KEY CHECK (char_length(btrim(cle)) BETWEEN 1 AND 120),
  debut timestamptz NOT NULL DEFAULT now(),
  nombre integer NOT NULL DEFAULT 1 CHECK (nombre >= 1)
);
CREATE INDEX tentatives_publiques_debut_idx ON public.tentatives_publiques(debut);

ALTER TABLE public.demandes_inscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acces_resultats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tentatives_publiques ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.demandes_inscription, public.acces_resultats, public.tentatives_publiques
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.demandes_inscription TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.acces_resultats TO service_role;

CREATE OR REPLACE FUNCTION public.compter_tentative(_cle text, _max integer, _minutes integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_nombre integer;
BEGIN
  IF _cle IS NULL OR char_length(btrim(_cle)) NOT BETWEEN 1 AND 120
     OR _max IS NULL OR _max < 1 OR _max > 10000
     OR _minutes IS NULL OR _minutes < 1 OR _minutes > 10080 THEN
    RAISE EXCEPTION 'Paramètres de limitation invalides' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.tentatives_publiques
  WHERE debut < pg_catalog.now() - interval '2 days';

  INSERT INTO public.tentatives_publiques AS t (cle)
  VALUES (_cle)
  ON CONFLICT (cle) DO UPDATE SET
    nombre = CASE
      WHEN t.debut < pg_catalog.now() - pg_catalog.make_interval(mins => _minutes) THEN 1
      ELSE t.nombre + 1
    END,
    debut = CASE
      WHEN t.debut < pg_catalog.now() - pg_catalog.make_interval(mins => _minutes) THEN pg_catalog.now()
      ELSE t.debut
    END
  RETURNING nombre INTO v_nombre;

  RETURN v_nombre <= _max;
END
$function$;

CREATE OR REPLACE FUNCTION public.accepter_demande_inscription(
  _demande_id uuid, _classe_id uuid, _acteur_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  d public.demandes_inscription%ROWTYPE;
  v_matricule text;
  v_eleve uuid;
  v_nom text;
BEGIN
  SELECT * INTO d
  FROM public.demandes_inscription
  WHERE id = _demande_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INSCRIPTION: Demande introuvable.';
  END IF;
  IF d.statut <> 'en_attente' THEN
    RAISE EXCEPTION 'INSCRIPTION: Cette demande a déjà été traitée.';
  END IF;

  SELECT p.nom INTO v_nom
  FROM public.profiles p
  JOIN public.user_roles r ON r.user_id = p.id
  WHERE p.id = _acteur_id
    AND p.actif
    AND r.etablissement_id = d.etablissement_id
    AND r.role::text IN ('dir', 'direction', 'admin');

  IF v_nom IS NULL THEN
    RAISE EXCEPTION 'INSCRIPTION: Action non autorisée.';
  END IF;

  PERFORM 1
  FROM public.classes c
  WHERE c.id = _classe_id
    AND c.etablissement_id = d.etablissement_id
    AND c.annee_scolaire = d.annee_scolaire
    AND NOT c.archivee;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INSCRIPTION: Choisissez une classe active de la même année scolaire dans votre école.';
  END IF;

  v_matricule := public.prochain_matricule(d.etablissement_id);

  INSERT INTO public.students(
    etablissement_id, classe_id, matricule, nom, postnom, prenom,
    date_naissance, sexe, adresse, details, photo_url
  )
  VALUES (
    d.etablissement_id, _classe_id, v_matricule, d.nom, d.postnom, d.prenom,
    d.date_naissance, d.sexe, d.adresse,
    d.details || pg_catalog.jsonb_build_object(
      'lieuNaissance', d.lieu_naissance,
      'ecoleProvenance', d.ecole_provenance,
      'responsableNom', d.responsable_nom,
      'responsableLien', d.responsable_lien,
      'responsableTelephone', d.responsable_telephone
    ),
    d.photo_chemin
  )
  RETURNING id INTO v_eleve;

  INSERT INTO public.acces_resultats(student_id, empreinte)
  VALUES (v_eleve, d.empreinte);

  UPDATE public.demandes_inscription
  SET statut = 'acceptee', student_id = v_eleve,
      traite_par = _acteur_id, traite_le = pg_catalog.now()
  WHERE id = d.id;

  INSERT INTO public.journal(
    etablissement_id, auteur_id, auteur_nom, action, cible, apres
  )
  VALUES (
    d.etablissement_id, _acteur_id, v_nom,
    'Inscription en ligne acceptée',
    d.nom || ' ' || d.prenom || ' · ' || v_matricule,
    pg_catalog.jsonb_build_object(
      'demande', d.id, 'eleve', v_eleve,
      'matricule', v_matricule, 'classe', _classe_id
    )
  );

  RETURN pg_catalog.jsonb_build_object('eleveId', v_eleve, 'matricule', v_matricule);
END
$function$;

REVOKE ALL ON FUNCTION public.compter_tentative(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.accepter_demande_inscription(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compter_tentative(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.accepter_demande_inscription(uuid, uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
