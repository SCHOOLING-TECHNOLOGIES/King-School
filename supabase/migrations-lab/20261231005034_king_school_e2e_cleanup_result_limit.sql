CREATE OR REPLACE FUNCTION public.ks_e2e_cleanup_inscriptions(
  _etablissement_id uuid,
  _run_prefix text,
  _acteur_id uuid,
  _visiteur_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_students uuid[] := ARRAY[]::uuid[];
  v_documents integer := 0;
  v_acces integer := 0;
  v_demandes integer := 0;
  v_eleves integer := 0;
  v_journal integer := 0;
  v_tentatives integer := 0;
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND session_user <> 'postgres' THEN
    RAISE EXCEPTION 'E2E cleanup réservé à service_role';
  END IF;

  IF _etablissement_id NOT IN (
    '10000000-0000-4000-8000-000000000001'::uuid,
    '10000000-0000-4000-8000-000000000002'::uuid
  ) THEN
    RAISE EXCEPTION 'E2E cleanup limité aux écoles fictives du Security Lab';
  END IF;

  IF _run_prefix IS NULL OR _run_prefix !~ '^KS-E2E-[A-F0-9]{12}$' THEN
    RAISE EXCEPTION 'Identifiant de recette invalide';
  END IF;

  IF _visiteur_hash IS NULL OR _visiteur_hash !~ '^[0-9a-f]{32}$' THEN
    RAISE EXCEPTION 'Empreinte visiteur invalide';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.etablissements
    WHERE id = _etablissement_id AND nom IN ('LAB TEST SCHOOL A', 'LAB TEST SCHOOL B')
  ) THEN
    RAISE EXCEPTION 'Établissement de recette non reconnu';
  END IF;

  SELECT coalesce(array_agg(id), ARRAY[]::uuid[])
  INTO v_students
  FROM public.students
  WHERE etablissement_id = _etablissement_id AND nom = _run_prefix;

  DELETE FROM public.documents_eleves
  WHERE etablissement_id = _etablissement_id AND student_id = ANY(v_students);
  GET DIAGNOSTICS v_documents = ROW_COUNT;

  DELETE FROM public.acces_resultats
  WHERE student_id = ANY(v_students);
  GET DIAGNOSTICS v_acces = ROW_COUNT;

  DELETE FROM public.demandes_inscription
  WHERE etablissement_id = _etablissement_id AND nom = _run_prefix;
  GET DIAGNOSTICS v_demandes = ROW_COUNT;

  DELETE FROM public.students
  WHERE etablissement_id = _etablissement_id AND nom = _run_prefix;
  GET DIAGNOSTICS v_eleves = ROW_COUNT;

  DELETE FROM public.journal
  WHERE etablissement_id = _etablissement_id
    AND auteur_id = _acteur_id
    AND (
      cible LIKE _run_prefix || '%'
      OR (action = 'Services en ligne modifiés' AND cible = 'École')
    );
  GET DIAGNOSTICS v_journal = ROW_COUNT;

  DELETE FROM public.tentatives_publiques
  WHERE cle IN (
    'inscription:' || _visiteur_hash,
    'suivi:' || _visiteur_hash,
    'resultats:' || _visiteur_hash,
    'inscription-ecole:' || _etablissement_id::text
  );
  GET DIAGNOSTICS v_tentatives = ROW_COUNT;

  RETURN pg_catalog.jsonb_build_object(
    'documents', v_documents,
    'access_codes', v_acces,
    'requests', v_demandes,
    'students', v_eleves,
    'journal_entries', v_journal,
    'rate_limit_entries', v_tentatives
  );
END
$function$;

REVOKE ALL ON FUNCTION public.ks_e2e_cleanup_inscriptions(uuid, text, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ks_e2e_cleanup_inscriptions(uuid, text, uuid, text)
  TO service_role;
