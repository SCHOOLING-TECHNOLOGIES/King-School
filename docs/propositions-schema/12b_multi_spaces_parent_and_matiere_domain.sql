-- KING SCHOOL — modèle d'identité multi-espaces / espace Parent
-- Vérifié dans King School Security Lab le 30/12/2026.
-- Production non modifiée. Revue, sauvegarde et accord requis avant tout déploiement.
--
-- Une identité Auth correspond à une personne et à un seul numéro de connexion.
-- roles_attribues conserve les appartenances par rôle ET par établissement.
-- user_roles conserve uniquement le contexte actif consommé par les fonctions RLS.
-- Parent est un espace séparé : il peut coexister avec un rôle établissement.
-- Une personne peut être Parent dans plusieurs écoles sans créer plusieurs comptes.

ALTER TABLE public.user_roles
  DROP CONSTRAINT IF EXISTS user_roles_ecole_selon_role;
ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_ecole_selon_role
  CHECK ((role IN ('plateforme','minedu_admin')) = (etablissement_id IS NULL));

CREATE TABLE IF NOT EXISTS public.roles_attribues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  etablissement_id uuid REFERENCES public.etablissements(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT roles_attribues_ecole_selon_role
    CHECK ((role IN ('plateforme','minedu_admin')) = (etablissement_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS roles_attribues_unique_ecole_idx
  ON public.roles_attribues(user_id, role, etablissement_id)
  WHERE etablissement_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS roles_attribues_unique_global_idx
  ON public.roles_attribues(user_id, role)
  WHERE etablissement_id IS NULL;
CREATE INDEX IF NOT EXISTS roles_attribues_compte_idx
  ON public.roles_attribues(user_id, etablissement_id, role);

-- Migration des rôles actuellement actifs vers les espaces attribués.
INSERT INTO public.roles_attribues(user_id, role, etablissement_id)
SELECT user_id, role, etablissement_id
FROM public.user_roles ur
WHERE NOT EXISTS (
  SELECT 1 FROM public.roles_attribues r
  WHERE r.user_id = ur.user_id AND r.role = ur.role
    AND r.etablissement_id IS NOT DISTINCT FROM ur.etablissement_id
);

REVOKE ALL ON public.roles_attribues FROM public, anon, authenticated;
GRANT SELECT ON public.roles_attribues TO authenticated;
GRANT ALL ON public.roles_attribues TO service_role;
ALTER TABLE public.roles_attribues ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS roles_attribues_lire_les_siens ON public.roles_attribues;
CREATE POLICY roles_attribues_lire_les_siens ON public.roles_attribues
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- Autorise Parent avec un rôle établissement ; garde DA + DE comme seul cumul
-- professionnel. Les combinaisons sont limitées à un même établissement.
CREATE OR REPLACE FUNCTION public.controler_role_attribue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'roles:' || NEW.user_id::text || ':' || COALESCE(NEW.etablissement_id::text, 'global'), 0
  ));
  IF NEW.role IN ('plateforme','minedu_admin') THEN
    IF NEW.etablissement_id IS NOT NULL THEN
      RAISE EXCEPTION 'COMPTE: Ce rôle doit être global.';
    END IF;
  ELSIF NEW.etablissement_id IS NULL THEN
    RAISE EXCEPTION 'COMPTE: Un rôle d''établissement doit être rattaché à une école.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.roles_attribues r
    WHERE r.user_id = NEW.user_id
      AND r.etablissement_id IS NOT DISTINCT FROM NEW.etablissement_id
      AND r.role <> NEW.role
      AND NOT (
        (NEW.role = 'parent' AND r.role::text IN ('dir','direction','admin','disc','prof','caisse','surv'))
        OR (r.role = 'parent' AND NEW.role::text IN ('dir','direction','admin','disc','prof','caisse','surv'))
        OR (NEW.role = 'admin' AND r.role = 'direction')
        OR (NEW.role = 'direction' AND r.role = 'admin')
      )
  ) THEN
    RAISE EXCEPTION 'COMPTE: Ces rôles ne peuvent pas être réunis dans le même espace.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.controler_role_attribue() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS roles_attribues_controle ON public.roles_attribues;
CREATE TRIGGER roles_attribues_controle
  BEFORE INSERT OR UPDATE ON public.roles_attribues
  FOR EACH ROW EXECUTE FUNCTION public.controler_role_attribue();

-- La ligne user_roles active doit toujours correspondre à un espace réellement attribué.
-- À l'insertion initiale, le premier rôle est enregistré dans roles_attribues.
CREATE OR REPLACE FUNCTION public.controler_role_actif()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'roles:' || NEW.user_id::text || ':' || COALESCE(NEW.etablissement_id::text, 'global'), 0
  ));
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.roles_attribues(user_id, role, etablissement_id)
    SELECT NEW.user_id, NEW.role, NEW.etablissement_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.roles_attribues r
      WHERE r.user_id = NEW.user_id AND r.role = NEW.role
        AND r.etablissement_id IS NOT DISTINCT FROM NEW.etablissement_id
    );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.roles_attribues r
    WHERE r.user_id = NEW.user_id AND r.role = NEW.role
      AND r.etablissement_id IS NOT DISTINCT FROM NEW.etablissement_id
  ) THEN
    RAISE EXCEPTION 'COMPTE: Ce rôle n''est pas attribué à ce compte dans cette école.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.controler_role_actif() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS user_roles_controle ON public.user_roles;
CREATE TRIGGER user_roles_controle
  BEFORE INSERT OR UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.controler_role_actif();

-- Switching : le serveur doit fournir le rôle ET l'école visés.
-- Le navigateur ne peut pas créer lui-même une appartenance.
DROP FUNCTION IF EXISTS public.choisir_role_actif(uuid, public.app_role);
CREATE OR REPLACE FUNCTION public.choisir_role_actif(
  _user_id uuid, _role public.app_role, _etablissement_id uuid
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_nom text;
  v_avant public.app_role;
  v_avant_ecole uuid;
  v_ecole_nom text;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> _user_id THEN
    RAISE EXCEPTION 'COMPTE: Action non autorisée.';
  END IF;
  SELECT p.nom INTO v_nom FROM public.profiles p
    WHERE p.id = _user_id AND p.actif;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPTE: Votre compte n''a plus accès à cette action.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.roles_attribues r
    LEFT JOIN public.etablissements e ON e.id = r.etablissement_id
    WHERE r.user_id = _user_id AND r.role = _role
      AND r.etablissement_id IS NOT DISTINCT FROM _etablissement_id
      AND (r.etablissement_id IS NULL OR e.actif)
  ) THEN
    RAISE EXCEPTION 'COMPTE: Cet espace ne vous est pas attribué ou votre école est suspendue.';
  END IF;

  SELECT role, etablissement_id INTO v_avant, v_avant_ecole
    FROM public.user_roles WHERE user_id = _user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPTE: Votre compte n''est pas configuré.';
  END IF;
  IF v_avant = _role AND v_avant_ecole IS NOT DISTINCT FROM _etablissement_id THEN
    RETURN;
  END IF;

  UPDATE public.user_roles
    SET role = _role, etablissement_id = _etablissement_id
    WHERE user_id = _user_id;
  IF _etablissement_id IS NOT NULL THEN
    SELECT nom INTO v_ecole_nom FROM public.etablissements WHERE id = _etablissement_id;
  ELSE
    v_ecole_nom := NULL;
  END IF;

  INSERT INTO public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, avant, apres)
  VALUES (
    _etablissement_id, _user_id, v_nom, 'Espace actif changé', v_nom,
    jsonb_build_object('role', v_avant, 'etablissement_id', v_avant_ecole),
    jsonb_build_object('role', _role, 'etablissement_id', _etablissement_id, 'etablissement', v_ecole_nom)
  );
END $$;
REVOKE ALL ON FUNCTION public.choisir_role_actif(uuid, public.app_role, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.choisir_role_actif(uuid, public.app_role, uuid) TO service_role;

-- Le Préfet gère les rôles du compte dans son école. Parent peut être ajouté à
-- un compte déjà créé (ex. Enseignant), sans créer un second identifiant Auth.
CREATE OR REPLACE FUNCTION public.definir_roles_compte(
  _acteur_id uuid, _cible_id uuid, _roles public.app_role[]
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_acteur text;
  v_ecole uuid;
  v_cible text;
  v_role_actif public.app_role;
  v_ecole_active uuid;
  v_avant jsonb;
BEGIN
  SELECT p.nom, ur.etablissement_id INTO v_acteur, v_ecole
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    JOIN public.etablissements e ON e.id = ur.etablissement_id
    WHERE ur.user_id = _acteur_id AND ur.role = 'dir' AND p.actif AND e.actif;
  IF NOT FOUND OR _acteur_id = _cible_id THEN
    RAISE EXCEPTION 'COMPTE: Action non autorisée pour votre profil.';
  END IF;
  IF COALESCE(cardinality(_roles), 0) = 0 THEN
    RAISE EXCEPTION 'COMPTE: Gardez au moins un rôle.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(_roles) r
    WHERE r IS NULL OR r::text NOT IN ('direction','admin','disc','prof','caisse','surv','parent')
  ) THEN
    RAISE EXCEPTION 'COMPTE: Ces rôles ne peuvent pas être attribués par le Préfet.';
  END IF;
  IF (
    (SELECT count(*) FROM unnest(_roles) r WHERE r <> 'parent') > 2
    OR (
      (SELECT count(*) FROM unnest(_roles) r WHERE r <> 'parent') = 2
      AND NOT ('admin' = ANY(_roles) AND 'direction' = ANY(_roles))
    )
  ) THEN
    RAISE EXCEPTION 'COMPTE: Le cumul professionnel autorisé est DA + DE ; Parent peut s''y ajouter.';
  END IF;
  IF (SELECT count(*) FROM unnest(_roles)) <> (SELECT count(DISTINCT r) FROM unnest(_roles) r) THEN
    RAISE EXCEPTION 'COMPTE: Un rôle est sélectionné en double.';
  END IF;

  SELECT p.nom INTO v_cible FROM public.profiles p
    WHERE p.id = _cible_id AND p.actif;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.roles_attribues r
    WHERE r.user_id = _cible_id AND r.etablissement_id = v_ecole
  ) THEN
    RAISE EXCEPTION 'COMPTE: Ce compte n''appartient pas à votre école.';
  END IF;

  SELECT role, etablissement_id INTO v_role_actif, v_ecole_active
    FROM public.user_roles WHERE user_id = _cible_id FOR UPDATE;
  SELECT COALESCE(jsonb_agg(role ORDER BY role), '[]'::jsonb) INTO v_avant
    FROM public.roles_attribues
    WHERE user_id = _cible_id AND etablissement_id = v_ecole;

  DELETE FROM public.roles_attribues
    WHERE user_id = _cible_id AND etablissement_id = v_ecole
      AND NOT (role = ANY(_roles));
  INSERT INTO public.roles_attribues(user_id, role, etablissement_id)
    SELECT _cible_id, r, v_ecole FROM unnest(_roles) r
    WHERE NOT EXISTS (
      SELECT 1 FROM public.roles_attribues existing
      WHERE existing.user_id = _cible_id AND existing.role = r
        AND existing.etablissement_id = v_ecole
    );

  IF v_ecole_active = v_ecole AND NOT (v_role_actif = ANY(_roles)) THEN
    UPDATE public.user_roles SET role = _roles[1]
      WHERE user_id = _cible_id;
  END IF;

  INSERT INTO public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, avant, apres)
    VALUES (v_ecole, _acteur_id, v_acteur, 'Rôles du compte modifiés', v_cible,
      jsonb_build_object('roles', v_avant), jsonb_build_object('roles', to_jsonb(_roles)));
END $$;
REVOKE ALL ON FUNCTION public.definir_roles_compte(uuid, uuid, public.app_role[]) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.definir_roles_compte(uuid, uuid, public.app_role[]) TO service_role;

-- Domaine de bulletin absent dans les deux schémas vérifiés (Lab et Production).
-- La valeur de repli empêche une matière sans domaine de casser le bulletin RDC.
ALTER TABLE public.matieres
  ADD COLUMN IF NOT EXISTS domaine text NOT NULL DEFAULT 'Autres branches';
