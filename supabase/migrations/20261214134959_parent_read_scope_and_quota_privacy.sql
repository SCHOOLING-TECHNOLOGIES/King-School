-- Remove direct parent reads from results, school statistics, and sensitive school records.
-- Server functions may still expose only the minimum child identity needed to file an absence report.
DROP POLICY IF EXISTS classes_lire_perimetre ON public.classes;
CREATE POLICY classes_lire_perimetre ON public.classes
  FOR SELECT TO authenticated
  USING (peut_voir_classe(id) AND NOT has_role(auth.uid(), 'parent'::app_role));

DROP POLICY IF EXISTS matieres_lire_classe ON public.matieres;
CREATE POLICY matieres_lire_classe ON public.matieres
  FOR SELECT TO authenticated
  USING (peut_voir_classe(classe_id) AND NOT has_role(auth.uid(), 'parent'::app_role));

DROP POLICY IF EXISTS students_lire_perimetre ON public.students;
CREATE POLICY students_lire_perimetre ON public.students
  FOR SELECT TO authenticated
  USING (peut_voir_eleve(id) AND NOT has_role(auth.uid(), 'parent'::app_role));

DROP POLICY IF EXISTS student_changements_lire ON public.student_changements;
CREATE POLICY student_changements_lire ON public.student_changements
  FOR SELECT TO authenticated
  USING (
    NOT has_role(auth.uid(), 'parent'::app_role)
    AND (
      peut_gerer_scolarite(etablissement_id)
      OR (has_role(auth.uid(), 'direction'::app_role) AND etablissement_id = current_etablissement_id())
      OR peut_voir_eleve(student_id)
    )
  );

DROP POLICY IF EXISTS evaluations_lire_perimetre ON public.evaluations;
CREATE POLICY evaluations_lire_perimetre ON public.evaluations
  FOR SELECT TO authenticated
  USING (peut_voir_evaluation(id) AND NOT has_role(auth.uid(), 'parent'::app_role));

DROP POLICY IF EXISTS notes_lire_perimetre ON public.notes;
CREATE POLICY notes_lire_perimetre ON public.notes
  FOR SELECT TO authenticated
  USING (peut_voir_evaluation(evaluation_id) AND NOT has_role(auth.uid(), 'parent'::app_role));

DROP POLICY IF EXISTS periodes_lire_perimetre ON public.periodes_scolaires;
CREATE POLICY periodes_lire_perimetre ON public.periodes_scolaires
  FOR SELECT TO authenticated
  USING (
    peut_gerer_scolarite(etablissement_id)
    OR (has_role(auth.uid(), 'direction'::app_role) AND etablissement_id = current_etablissement_id())
    OR (has_role(auth.uid(), 'prof'::app_role) AND etablissement_id = current_etablissement_id())
  );

DROP POLICY IF EXISTS sessions_appel_lire ON public.sessions_appel;
CREATE POLICY sessions_appel_lire ON public.sessions_appel
  FOR SELECT TO authenticated
  USING (
    ((has_role(auth.uid(), 'dir'::app_role) OR has_role(auth.uid(), 'direction'::app_role) OR has_role(auth.uid(), 'surv'::app_role))
      AND etablissement_id = current_etablissement_id())
    OR (has_role(auth.uid(), 'prof'::app_role) AND peut_voir_classe(classe_id))
  );

DROP POLICY IF EXISTS presences_lire ON public.presences;
CREATE POLICY presences_lire ON public.presences
  FOR SELECT TO authenticated
  USING (
    ((has_role(auth.uid(), 'dir'::app_role) OR has_role(auth.uid(), 'direction'::app_role) OR has_role(auth.uid(), 'surv'::app_role))
      AND etablissement_id = current_etablissement_id())
    OR (has_role(auth.uid(), 'prof'::app_role) AND peut_voir_eleve(student_id))
  );

DROP POLICY IF EXISTS incidents_lire ON public.incidents;
CREATE POLICY incidents_lire ON public.incidents
  FOR SELECT TO authenticated
  USING (
    ((has_role(auth.uid(), 'dir'::app_role) OR has_role(auth.uid(), 'direction'::app_role)
      OR has_role(auth.uid(), 'disc'::app_role) OR has_role(auth.uid(), 'surv'::app_role))
      AND etablissement_id = current_etablissement_id())
    OR (has_role(auth.uid(), 'prof'::app_role) AND peut_voir_eleve(student_id))
  );

DROP POLICY IF EXISTS sanctions_lire ON public.sanctions;
CREATE POLICY sanctions_lire ON public.sanctions
  FOR SELECT TO authenticated
  USING (
    ((has_role(auth.uid(), 'dir'::app_role) OR has_role(auth.uid(), 'direction'::app_role)
      OR has_role(auth.uid(), 'disc'::app_role))
      AND etablissement_id = current_etablissement_id())
  );

DROP POLICY IF EXISTS discipline_decisions_read ON public.discipline_decisions;
CREATE POLICY discipline_decisions_read ON public.discipline_decisions
  FOR SELECT TO authenticated
  USING (
    etablissement_id = current_etablissement_id()
    AND (has_role(auth.uid(), 'dir'::app_role) OR has_role(auth.uid(), 'direction'::app_role) OR has_role(auth.uid(), 'disc'::app_role))
  );

DROP POLICY IF EXISTS discipline_bands_read ON public.discipline_bands;
CREATE POLICY discipline_bands_read ON public.discipline_bands
  FOR SELECT TO authenticated
  USING (
    etablissement_id = current_etablissement_id()
    AND (has_role(auth.uid(), 'dir'::app_role) OR has_role(auth.uid(), 'direction'::app_role) OR has_role(auth.uid(), 'disc'::app_role))
  );

DROP POLICY IF EXISTS discipline_measures_read ON public.discipline_measures;
CREATE POLICY discipline_measures_read ON public.discipline_measures
  FOR SELECT TO authenticated
  USING (
    etablissement_id = current_etablissement_id()
    AND (has_role(auth.uid(), 'dir'::app_role) OR has_role(auth.uid(), 'direction'::app_role) OR has_role(auth.uid(), 'disc'::app_role))
  );

DROP POLICY IF EXISTS discipline_settings_read ON public.discipline_settings;
CREATE POLICY discipline_settings_read ON public.discipline_settings
  FOR SELECT TO authenticated
  USING (
    etablissement_id = current_etablissement_id()
    AND (has_role(auth.uid(), 'dir'::app_role) OR has_role(auth.uid(), 'direction'::app_role) OR has_role(auth.uid(), 'disc'::app_role))
  );

DROP POLICY IF EXISTS justificatifs_lire ON public.justificatifs;
CREATE POLICY justificatifs_lire ON public.justificatifs
  FOR SELECT TO authenticated
  USING (
    (has_role(auth.uid(), 'dir'::app_role) OR has_role(auth.uid(), 'direction'::app_role) OR has_role(auth.uid(), 'surv'::app_role))
    AND etablissement_id = current_etablissement_id()
  );

DROP POLICY IF EXISTS ks3_quota_definitions_read_relevant ON public.ks3_quota_definitions;
CREATE POLICY ks3_quota_definitions_read_relevant ON public.ks3_quota_definitions
  FOR SELECT TO authenticated
  USING (audience = 'school' AND has_role(auth.uid(), 'dir'::app_role));

DROP POLICY IF EXISTS ks3_quota_usage_read_own ON public.ks3_quota_usage;
CREATE POLICY ks3_quota_usage_read_own ON public.ks3_quota_usage
  FOR SELECT TO authenticated
  USING (
    school_id IS NOT NULL
    AND school_subscriber_user_id = auth.uid()
    AND has_role(auth.uid(), 'dir'::app_role)
    AND school_id = current_etablissement_id()
  );

DROP POLICY IF EXISTS ks3_plan_quotas_read_relevant ON public.ks3_subscription_plan_quotas;
CREATE POLICY ks3_plan_quotas_read_relevant ON public.ks3_subscription_plan_quotas
  FOR SELECT TO authenticated
  USING (
    active
    AND EXISTS (
      SELECT 1 FROM public.ks3_subscription_plans p
      JOIN public.ks3_quota_definitions q ON q.id = ks3_subscription_plan_quotas.quota_id
      WHERE p.id = ks3_subscription_plan_quotas.plan_id
        AND p.active AND p.audience = 'school'
        AND q.active AND q.audience = 'school'
        AND has_role(auth.uid(), 'dir'::app_role)
    )
  );

DROP POLICY IF EXISTS ks3_plans_read_active ON public.ks3_subscription_plans;
CREATE POLICY ks3_plans_read_active ON public.ks3_subscription_plans
  FOR SELECT TO authenticated
  USING (active AND has_role(auth.uid(), 'dir'::app_role));