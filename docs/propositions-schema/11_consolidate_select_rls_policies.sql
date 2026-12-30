-- KING SCHOOL — consolidated permissive RLS SELECT policies.
-- TESTED ONLY in the isolated Supabase Free lab; do not apply to production without
-- a reviewed new Supabase CLI migration, backup, complete integration tests and explicit GO.
-- The previous ALL + SELECT policies are replaced by a SELECT policy plus distinct
-- INSERT / UPDATE / DELETE policies, preserving row predicates for each operation.

-- classes
DROP POLICY IF EXISTS classes_gerer_prefet ON public.classes;
DROP POLICY IF EXISTS classes_lire_perimetre ON public.classes;
DROP POLICY IF EXISTS classes_select_scope ON public.classes;
DROP POLICY IF EXISTS classes_insert_manage ON public.classes;
DROP POLICY IF EXISTS classes_update_manage ON public.classes;
DROP POLICY IF EXISTS classes_delete_manage ON public.classes;
CREATE POLICY classes_select_scope ON public.classes FOR SELECT TO authenticated USING (private.peut_gerer_scolarite(etablissement_id) OR (private.peut_voir_classe(id) AND NOT private.has_role((SELECT auth.uid()),'parent'::app_role)));
CREATE POLICY classes_insert_manage ON public.classes FOR INSERT TO authenticated WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY classes_update_manage ON public.classes FOR UPDATE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id)) WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY classes_delete_manage ON public.classes FOR DELETE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id));

-- discipline_bands
DROP POLICY IF EXISTS discipline_bands_manage ON public.discipline_bands;
DROP POLICY IF EXISTS discipline_bands_read ON public.discipline_bands;
DROP POLICY IF EXISTS discipline_bands_select_scope ON public.discipline_bands;
DROP POLICY IF EXISTS discipline_bands_insert_manage ON public.discipline_bands;
DROP POLICY IF EXISTS discipline_bands_update_manage ON public.discipline_bands;
DROP POLICY IF EXISTS discipline_bands_delete_manage ON public.discipline_bands;
CREATE POLICY discipline_bands_select_scope ON public.discipline_bands FOR SELECT TO authenticated USING (etablissement_id = private.current_etablissement_id() AND (private.has_role((SELECT auth.uid()),'dir'::app_role) OR private.has_role((SELECT auth.uid()),'direction'::app_role) OR private.has_role((SELECT auth.uid()),'disc'::app_role)));
CREATE POLICY discipline_bands_insert_manage ON public.discipline_bands FOR INSERT TO authenticated WITH CHECK (etablissement_id = private.current_etablissement_id() AND private.has_role((SELECT auth.uid()),'dir'::app_role));
CREATE POLICY discipline_bands_update_manage ON public.discipline_bands FOR UPDATE TO authenticated USING (etablissement_id = private.current_etablissement_id() AND private.has_role((SELECT auth.uid()),'dir'::app_role)) WITH CHECK (etablissement_id = private.current_etablissement_id() AND private.has_role((SELECT auth.uid()),'dir'::app_role));
CREATE POLICY discipline_bands_delete_manage ON public.discipline_bands FOR DELETE TO authenticated USING (etablissement_id = private.current_etablissement_id() AND private.has_role((SELECT auth.uid()),'dir'::app_role));

-- discipline_measures
DROP POLICY IF EXISTS discipline_measures_manage ON public.discipline_measures;
DROP POLICY IF EXISTS discipline_measures_read ON public.discipline_measures;
DROP POLICY IF EXISTS discipline_measures_select_scope ON public.discipline_measures;
DROP POLICY IF EXISTS discipline_measures_insert_manage ON public.discipline_measures;
DROP POLICY IF EXISTS discipline_measures_update_manage ON public.discipline_measures;
DROP POLICY IF EXISTS discipline_measures_delete_manage ON public.discipline_measures;
CREATE POLICY discipline_measures_select_scope ON public.discipline_measures FOR SELECT TO authenticated USING (etablissement_id = private.current_etablissement_id() AND (private.has_role((SELECT auth.uid()),'dir'::app_role) OR private.has_role((SELECT auth.uid()),'direction'::app_role) OR private.has_role((SELECT auth.uid()),'disc'::app_role)));
CREATE POLICY discipline_measures_insert_manage ON public.discipline_measures FOR INSERT TO authenticated WITH CHECK (etablissement_id = private.current_etablissement_id() AND private.has_role((SELECT auth.uid()),'dir'::app_role));
CREATE POLICY discipline_measures_update_manage ON public.discipline_measures FOR UPDATE TO authenticated USING (etablissement_id = private.current_etablissement_id() AND private.has_role((SELECT auth.uid()),'dir'::app_role)) WITH CHECK (etablissement_id = private.current_etablissement_id() AND private.has_role((SELECT auth.uid()),'dir'::app_role));
CREATE POLICY discipline_measures_delete_manage ON public.discipline_measures FOR DELETE TO authenticated USING (etablissement_id = private.current_etablissement_id() AND private.has_role((SELECT auth.uid()),'dir'::app_role));

-- evaluations
DROP POLICY IF EXISTS evaluations_gerer_autorises ON public.evaluations;
DROP POLICY IF EXISTS evaluations_lire_perimetre ON public.evaluations;
DROP POLICY IF EXISTS evaluations_select_scope ON public.evaluations;
DROP POLICY IF EXISTS evaluations_insert_manage ON public.evaluations;
DROP POLICY IF EXISTS evaluations_update_manage ON public.evaluations;
DROP POLICY IF EXISTS evaluations_delete_manage ON public.evaluations;
CREATE POLICY evaluations_select_scope ON public.evaluations FOR SELECT TO authenticated USING (private.peut_gerer_evaluation(id) OR (private.peut_voir_evaluation(id) AND NOT private.has_role((SELECT auth.uid()),'parent'::app_role)));
CREATE POLICY evaluations_insert_manage ON public.evaluations FOR INSERT TO authenticated WITH CHECK (private.peut_gerer_evaluation(id));
CREATE POLICY evaluations_update_manage ON public.evaluations FOR UPDATE TO authenticated USING (private.peut_gerer_evaluation(id)) WITH CHECK (private.peut_gerer_evaluation(id));
CREATE POLICY evaluations_delete_manage ON public.evaluations FOR DELETE TO authenticated USING (private.peut_gerer_evaluation(id));

-- matieres
DROP POLICY IF EXISTS matieres_gerer_prefet ON public.matieres;
DROP POLICY IF EXISTS matieres_lire_classe ON public.matieres;
DROP POLICY IF EXISTS matieres_select_scope ON public.matieres;
DROP POLICY IF EXISTS matieres_insert_manage ON public.matieres;
DROP POLICY IF EXISTS matieres_update_manage ON public.matieres;
DROP POLICY IF EXISTS matieres_delete_manage ON public.matieres;
CREATE POLICY matieres_select_scope ON public.matieres FOR SELECT TO authenticated USING (private.peut_gerer_scolarite(etablissement_id) OR (private.peut_voir_classe(classe_id) AND NOT private.has_role((SELECT auth.uid()),'parent'::app_role)));
CREATE POLICY matieres_insert_manage ON public.matieres FOR INSERT TO authenticated WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY matieres_update_manage ON public.matieres FOR UPDATE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id)) WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY matieres_delete_manage ON public.matieres FOR DELETE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id));

-- notes
DROP POLICY IF EXISTS notes_gerer_autorises ON public.notes;
DROP POLICY IF EXISTS notes_lire_perimetre ON public.notes;
DROP POLICY IF EXISTS notes_select_scope ON public.notes;
DROP POLICY IF EXISTS notes_insert_manage ON public.notes;
DROP POLICY IF EXISTS notes_update_manage ON public.notes;
DROP POLICY IF EXISTS notes_delete_manage ON public.notes;
CREATE POLICY notes_select_scope ON public.notes FOR SELECT TO authenticated USING (private.peut_gerer_evaluation(evaluation_id) OR (private.peut_voir_evaluation(evaluation_id) AND NOT private.has_role((SELECT auth.uid()),'parent'::app_role)));
CREATE POLICY notes_insert_manage ON public.notes FOR INSERT TO authenticated WITH CHECK (private.peut_gerer_evaluation(evaluation_id));
CREATE POLICY notes_update_manage ON public.notes FOR UPDATE TO authenticated USING (private.peut_gerer_evaluation(evaluation_id)) WITH CHECK (private.peut_gerer_evaluation(evaluation_id));
CREATE POLICY notes_delete_manage ON public.notes FOR DELETE TO authenticated USING (private.peut_gerer_evaluation(evaluation_id));

-- periodes_scolaires
DROP POLICY IF EXISTS periodes_discipline_read ON public.periodes_scolaires;
DROP POLICY IF EXISTS periodes_gerer_prefet ON public.periodes_scolaires;
DROP POLICY IF EXISTS periodes_lire_perimetre ON public.periodes_scolaires;
DROP POLICY IF EXISTS periodes_scolaires_select_scope ON public.periodes_scolaires;
DROP POLICY IF EXISTS periodes_scolaires_insert_manage ON public.periodes_scolaires;
DROP POLICY IF EXISTS periodes_scolaires_update_manage ON public.periodes_scolaires;
DROP POLICY IF EXISTS periodes_scolaires_delete_manage ON public.periodes_scolaires;
CREATE POLICY periodes_scolaires_select_scope ON public.periodes_scolaires FOR SELECT TO authenticated USING ((etablissement_id = private.current_etablissement_id() AND private.has_role((SELECT auth.uid()),'disc'::app_role)) OR private.peut_gerer_scolarite(etablissement_id) OR (private.has_role((SELECT auth.uid()),'direction'::app_role) AND etablissement_id = private.current_etablissement_id()) OR (private.has_role((SELECT auth.uid()),'prof'::app_role) AND etablissement_id = private.current_etablissement_id()));
CREATE POLICY periodes_scolaires_insert_manage ON public.periodes_scolaires FOR INSERT TO authenticated WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY periodes_scolaires_update_manage ON public.periodes_scolaires FOR UPDATE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id)) WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY periodes_scolaires_delete_manage ON public.periodes_scolaires FOR DELETE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id));

-- student_changements
DROP POLICY IF EXISTS student_changements_gerer_prefet ON public.student_changements;
DROP POLICY IF EXISTS student_changements_lire ON public.student_changements;
DROP POLICY IF EXISTS student_changements_select_scope ON public.student_changements;
DROP POLICY IF EXISTS student_changements_insert_manage ON public.student_changements;
DROP POLICY IF EXISTS student_changements_update_manage ON public.student_changements;
DROP POLICY IF EXISTS student_changements_delete_manage ON public.student_changements;
CREATE POLICY student_changements_select_scope ON public.student_changements FOR SELECT TO authenticated USING (private.peut_gerer_scolarite(etablissement_id) OR (NOT private.has_role((SELECT auth.uid()),'parent'::app_role) AND (private.peut_gerer_scolarite(etablissement_id) OR (private.has_role((SELECT auth.uid()),'direction'::app_role) AND etablissement_id = private.current_etablissement_id()) OR private.peut_voir_eleve(student_id))));
CREATE POLICY student_changements_insert_manage ON public.student_changements FOR INSERT TO authenticated WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY student_changements_update_manage ON public.student_changements FOR UPDATE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id)) WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY student_changements_delete_manage ON public.student_changements FOR DELETE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id));

-- student_parents
DROP POLICY IF EXISTS student_parents_gerer_prefet ON public.student_parents;
DROP POLICY IF EXISTS student_parents_lire ON public.student_parents;
DROP POLICY IF EXISTS student_parents_select_scope ON public.student_parents;
DROP POLICY IF EXISTS student_parents_insert_manage ON public.student_parents;
DROP POLICY IF EXISTS student_parents_update_manage ON public.student_parents;
DROP POLICY IF EXISTS student_parents_delete_manage ON public.student_parents;
CREATE POLICY student_parents_select_scope ON public.student_parents FOR SELECT TO authenticated USING (parent_user_id = (SELECT auth.uid()) OR private.peut_gerer_scolarite(etablissement_id) OR (private.has_role((SELECT auth.uid()),'direction'::app_role) AND etablissement_id = private.current_etablissement_id()));
CREATE POLICY student_parents_insert_manage ON public.student_parents FOR INSERT TO authenticated WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY student_parents_update_manage ON public.student_parents FOR UPDATE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id)) WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY student_parents_delete_manage ON public.student_parents FOR DELETE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id));

-- students
DROP POLICY IF EXISTS students_gerer_prefet ON public.students;
DROP POLICY IF EXISTS students_lire_perimetre ON public.students;
DROP POLICY IF EXISTS students_select_scope ON public.students;
DROP POLICY IF EXISTS students_insert_manage ON public.students;
DROP POLICY IF EXISTS students_update_manage ON public.students;
DROP POLICY IF EXISTS students_delete_manage ON public.students;
CREATE POLICY students_select_scope ON public.students FOR SELECT TO authenticated USING (private.peut_gerer_scolarite(etablissement_id) OR (private.peut_voir_eleve(id) AND NOT private.has_role((SELECT auth.uid()),'parent'::app_role)));
CREATE POLICY students_insert_manage ON public.students FOR INSERT TO authenticated WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY students_update_manage ON public.students FOR UPDATE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id)) WITH CHECK (private.peut_gerer_scolarite(etablissement_id));
CREATE POLICY students_delete_manage ON public.students FOR DELETE TO authenticated USING (private.peut_gerer_scolarite(etablissement_id));
