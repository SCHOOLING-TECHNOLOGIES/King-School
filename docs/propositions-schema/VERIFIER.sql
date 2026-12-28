-- Lecture seule : à lancer avant et après chaque étape. « absent » = le fichier reste à appliquer.
select fichier, case when present then 'appliqué' else 'absent' end as etat from (values
  ('0004_finances', to_regclass('public.paiements') is not null),
  ('0005_convocations', to_regclass('public.convocations') is not null),
  ('0006_horaires', to_regclass('public.horaires_cours') is not null),
  ('01_valeurs_roles', (select count(*) = 2 from pg_enum where enumtypid = 'public.app_role'::regtype and enumlabel in ('admin','minedu_admin'))),
  ('02_roles_cumules', to_regclass('public.roles_attribues') is not null),
  ('03_espace_ministere', to_regprocedure('public.statistiques_ministere()') is not null),
  ('04_abonnements_v51', to_regprocedure('public.ks3_traiter_evenement_paiement(text,text,text,text,bigint,text)') is not null),
  ('05_donnees_personnelles', not has_column_privilege('authenticated','public.students','adresse','select')),
  ('06_inscriptions_en_ligne', to_regclass('public.demandes_inscription') is not null),
  ('07_dossier_et_bulletin', to_regclass('public.documents_eleves') is not null)
) t(fichier, present) order by 1;
