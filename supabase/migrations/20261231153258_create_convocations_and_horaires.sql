-- Convocations and weekly class schedules.
-- Business access is enforced by authenticated Supabase Edge Functions.
-- These tables intentionally expose no direct anon/authenticated privileges.

create table if not exists public.convocations (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  student_id uuid not null,
  motif text not null,
  message text not null,
  date_convocation date not null,
  statut text not null default 'nouvelle',
  auteur_id uuid not null references public.profiles(id) on delete restrict,
  consultee_le timestamptz,
  cloturee_le timestamptz,
  cloturee_par uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint convocations_student_school_fk
    foreign key (student_id, etablissement_id)
    references public.students(id, etablissement_id) on delete cascade,
  constraint convocations_motif_length_check
    check (char_length(btrim(motif)) between 3 and 160),
  constraint convocations_message_length_check
    check (char_length(btrim(message)) between 3 and 1200),
  constraint convocations_statut_check
    check (statut in ('nouvelle', 'consultee', 'cloturee')),
  constraint convocations_state_timestamps_check
    check (
      (statut = 'nouvelle' and consultee_le is null and cloturee_le is null and cloturee_par is null)
      or (statut = 'consultee' and consultee_le is not null and cloturee_le is null and cloturee_par is null)
      or (statut = 'cloturee' and cloturee_le is not null and cloturee_par is not null)
    )
);

create index if not exists convocations_school_date_idx
  on public.convocations (etablissement_id, date_convocation desc, created_at desc);
create index if not exists convocations_student_date_idx
  on public.convocations (student_id, date_convocation desc);

create table if not exists public.horaires_cours (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  classe_id uuid not null,
  matiere_id uuid not null references public.matieres(id) on delete restrict,
  professeur_id uuid references public.profiles(id) on delete set null,
  jour smallint not null,
  periode smallint not null,
  heure_debut time,
  heure_fin time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint horaires_cours_class_school_fk
    foreign key (classe_id, etablissement_id)
    references public.classes(id, etablissement_id) on delete cascade,
  constraint horaires_cours_jour_check check (jour between 1 and 7),
  constraint horaires_cours_periode_check check (periode between 1 and 24),
  constraint horaires_cours_hours_pair_check check ((heure_debut is null) = (heure_fin is null)),
  constraint horaires_cours_hours_order_check check (heure_fin is null or heure_fin > heure_debut),
  constraint horaires_cours_class_slot_key unique (classe_id, jour, periode)
);

create unique index if not exists horaires_cours_teacher_slot_key
  on public.horaires_cours (professeur_id, jour, periode)
  where professeur_id is not null;
create index if not exists horaires_cours_school_class_idx
  on public.horaires_cours (etablissement_id, classe_id, jour, periode);
create index if not exists horaires_cours_subject_idx
  on public.horaires_cours (matiere_id);

alter table public.convocations enable row level security;
alter table public.horaires_cours enable row level security;

revoke all on table public.convocations from anon, authenticated;
revoke all on table public.horaires_cours from anon, authenticated;
grant all on table public.convocations to service_role;
grant all on table public.horaires_cours to service_role;

comment on table public.convocations is
  'Convocations scolaires privées, consultables par les rôles autorisés et le parent lié à l’élève via Edge Functions.';
comment on table public.horaires_cours is
  'Grille hebdomadaire des cours, gérée exclusivement par les Edge Functions authentifiées.';
