-- PROPOSITION : non appliquée à Supabase. Dossier complet de l'élève, photo et PDF rangés par classe,
-- points par période et bulletin selon la présentation en usage en RDC.

-- Renseignements complets (naissance, famille, scolarité, santé). Le format est vérifié par l'application.
alter table public.demandes_inscription
  add column details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and pg_column_size(details) < 16000),
  add column photo_chemin text;
alter table public.students
  add column details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and pg_column_size(details) < 16000);

alter table public.etablissements
  add column province text not null default '' check (char_length(province) <= 60),
  add column commune text not null default '' check (char_length(commune) <= 80),
  add column code_ecole text not null default '' check (char_length(code_ecole) <= 40);

alter table public.matieres add column domaine text not null default '' check (char_length(domaine) <= 80);

-- Colonne du bulletin où compte l'évaluation : P1 à P6 pour les périodes, EX1 à EX3 pour les examens.
alter table public.evaluations add column colonne text check (colonne in ('P1','P2','P3','P4','P5','P6','EX1','EX2','EX3'));
-- Point de départ pour les évaluations du primaire. Au secondaire, l'année compte deux semestres : l'école choisit.
update public.evaluations e set colonne = case when e.type = 'composition' then 'EX' || p.trimestre else 'P' || (p.trimestre * 2 - 1) end
from public.periodes_scolaires p, public.classes c
where p.id = e.periode_id and c.id = e.classe_id and c.niveau ~* '(primaire|maternelle)';
create index evaluations_colonne_idx on public.evaluations(classe_id, colonne);

create table public.bulletins_eleves (
  student_id uuid not null,
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  annee_scolaire text not null,
  -- { "P1": { "application": "B", "conduite": "TB" }, ... }
  appreciations jsonb not null default '{}'::jsonb check (jsonb_typeof(appreciations) = 'object'),
  decision text not null default '' check (decision in ('','passe','double','echoue','repechage')),
  updated_at timestamptz not null default now(),
  primary key (student_id, annee_scolaire),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete cascade
);

create table public.documents_eleves (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  student_id uuid not null,
  classe_id uuid not null,
  annee_scolaire text not null,
  type text not null check (type in ('fiche','bulletin')),
  chemin text not null unique,
  auteur_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete cascade,
  foreign key (classe_id, etablissement_id) references public.classes(id, etablissement_id) on delete cascade,
  unique (student_id, classe_id, annee_scolaire, type)
);
create index documents_classe_idx on public.documents_eleves(classe_id, type);

alter table public.bulletins_eleves enable row level security;
alter table public.documents_eleves enable row level security;
revoke all on public.bulletins_eleves, public.documents_eleves from public, anon, authenticated;
grant all on public.bulletins_eleves, public.documents_eleves to service_role;

-- Espace de fichiers privé : aucune règle d'accès, donc seul le serveur de l'application lit et écrit.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
    values ('dossiers-eleves', 'dossiers-eleves', false, 2097152, array['image/jpeg','application/pdf'])
    on conflict (id) do nothing;
  end if;
end $$;

-- Même fonction qu'en 06 ; le dossier complet et la photo suivent l'élève.
create or replace function public.accepter_demande_inscription(_demande_id uuid, _classe_id uuid, _acteur_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare d public.demandes_inscription; v_matricule text; v_eleve uuid; v_nom text;
begin
  select p.nom into v_nom from public.profiles p
    join public.user_roles r on r.user_id = p.id
    join public.demandes_inscription x on x.id = _demande_id and x.etablissement_id = r.etablissement_id
    where p.id = _acteur_id and p.actif and r.role in ('dir','direction','admin');
  if v_nom is null then raise exception 'INSCRIPTION: Action non autorisée.'; end if;
  select * into d from public.demandes_inscription where id = _demande_id for update;
  if d.statut <> 'en_attente' then raise exception 'INSCRIPTION: Cette demande a déjà été traitée.'; end if;
  perform 1 from public.classes where id = _classe_id and etablissement_id = d.etablissement_id and not archivee;
  if not found then raise exception 'INSCRIPTION: Choisissez une classe active de votre école.'; end if;
  v_matricule := public.prochain_matricule(d.etablissement_id);
  insert into public.students(etablissement_id, classe_id, matricule, nom, postnom, prenom, date_naissance, sexe, adresse, details, photo_url)
    values (d.etablissement_id, _classe_id, v_matricule, d.nom, d.postnom, d.prenom, d.date_naissance, d.sexe, d.adresse,
      d.details || jsonb_build_object('lieuNaissance', d.lieu_naissance, 'ecoleProvenance', d.ecole_provenance,
        'responsableNom', d.responsable_nom, 'responsableLien', d.responsable_lien, 'responsableTelephone', d.responsable_telephone),
      d.photo_chemin)
    returning id into v_eleve;
  insert into public.acces_resultats(student_id, empreinte) values (v_eleve, d.empreinte);
  update public.demandes_inscription set statut = 'acceptee', student_id = v_eleve, traite_par = _acteur_id, traite_le = now()
    where id = d.id;
  insert into public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, apres)
    values (d.etablissement_id, _acteur_id, v_nom, 'Inscription en ligne acceptée', d.nom || ' ' || d.prenom || ' · ' || v_matricule,
      jsonb_build_object('demande', d.id, 'eleve', v_eleve, 'matricule', v_matricule, 'classe', _classe_id));
  return jsonb_build_object('eleveId', v_eleve, 'matricule', v_matricule);
end $$;
notify pgrst, 'reload schema';
