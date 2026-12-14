-- Phase 4 : appels, incidents avec validation et justificatifs d'absence.
create table public.sessions_appel (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  classe_id uuid not null,
  date_appel date not null,
  periode text not null default 'Matin' check (char_length(btrim(periode)) between 2 and 40),
  auteur_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (classe_id, etablissement_id) references public.classes(id, etablissement_id) on delete restrict,
  unique (classe_id, date_appel, periode),
  unique (id, etablissement_id)
);
create index sessions_appel_date_idx on public.sessions_appel(etablissement_id, date_appel desc, classe_id);

create table public.presences (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  session_id uuid not null,
  student_id uuid not null references public.students(id) on delete cascade,
  statut text not null check (statut in ('P','R','J','A')),
  heure_retard time,
  motif text not null default '' check (char_length(motif) <= 240),
  auteur_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (session_id, etablissement_id) references public.sessions_appel(id, etablissement_id) on delete cascade,
  unique (session_id, student_id),
  check ((statut = 'R') or (heure_retard is null and motif = ''))
);
create index presences_eleve_date_idx on public.presences(etablissement_id, student_id, created_at desc);
create trigger presences_set_updated_at before update on public.presences
  for each row execute function public.set_updated_at();

create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  date_incident date not null default current_date,
  type text not null check (type in ('retard_repetitif','absence_non_justifiee','perturbation','comportement','autre')),
  motif text not null check (char_length(btrim(motif)) between 3 and 1000),
  statut text not null default 'a_valider' check (statut in ('a_valider','valide','rejete')),
  auteur_id uuid references public.profiles(id) on delete set null,
  valide_par uuid references public.profiles(id) on delete set null,
  valide_le timestamptz,
  created_at timestamptz not null default now(),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete cascade
);
create index incidents_eleve_date_idx on public.incidents(etablissement_id, student_id, date_incident desc);

create table public.justificatifs (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  student_id uuid not null,
  parent_user_id uuid not null references public.profiles(id) on delete cascade,
  date_absence date not null,
  texte text not null check (char_length(btrim(texte)) between 3 and 1000),
  statut text not null default 'a_traiter' check (statut in ('a_traiter','valide','rejete')),
  reponse text not null default '' check (char_length(reponse) <= 500),
  traite_par uuid references public.profiles(id) on delete set null,
  traite_le timestamptz,
  created_at timestamptz not null default now(),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete cascade
);
create index justificatifs_ecole_statut_idx on public.justificatifs(etablissement_id, statut, created_at desc);
create index justificatifs_parent_idx on public.justificatifs(parent_user_id, created_at desc);

create table public.sanctions (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  student_id uuid not null,
  type text not null check (type in ('observation','avertissement','retenue','exclusion')),
  date_sanction date not null default current_date,
  motif text not null default '' check (char_length(motif) <= 1000),
  auteur_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete cascade
);
create index sanctions_eleve_date_idx on public.sanctions(etablissement_id, student_id, date_sanction desc);

grant select on public.sessions_appel, public.presences, public.incidents, public.justificatifs, public.sanctions to authenticated;
grant all on public.sessions_appel, public.presences, public.incidents, public.justificatifs, public.sanctions to service_role;
alter table public.sessions_appel enable row level security;
alter table public.presences enable row level security;
alter table public.incidents enable row level security;
alter table public.justificatifs enable row level security;
alter table public.sanctions enable row level security;

create policy sessions_appel_lire on public.sessions_appel for select to authenticated using (
  (public.has_role(auth.uid(), 'dir') or public.has_role(auth.uid(), 'direction') or public.has_role(auth.uid(), 'surv'))
  and etablissement_id = public.current_etablissement_id()
  or (public.has_role(auth.uid(), 'prof') and public.peut_voir_classe(classe_id))
  or (public.has_role(auth.uid(), 'parent') and public.peut_voir_classe(classe_id))
);
create policy presences_lire on public.presences for select to authenticated using (
  (public.has_role(auth.uid(), 'dir') or public.has_role(auth.uid(), 'direction') or public.has_role(auth.uid(), 'surv'))
  and etablissement_id = public.current_etablissement_id()
  or (public.has_role(auth.uid(), 'prof') and public.peut_voir_eleve(student_id))
  or (public.has_role(auth.uid(), 'parent') and public.peut_voir_eleve(student_id))
);
create policy incidents_lire on public.incidents for select to authenticated using (
  ((public.has_role(auth.uid(), 'dir') or public.has_role(auth.uid(), 'direction') or public.has_role(auth.uid(), 'disc') or public.has_role(auth.uid(), 'surv'))
    and etablissement_id = public.current_etablissement_id())
  or (public.has_role(auth.uid(), 'prof') and public.peut_voir_eleve(student_id))
  or (public.has_role(auth.uid(), 'parent') and statut = 'valide' and public.peut_voir_eleve(student_id))
);
create policy justificatifs_lire on public.justificatifs for select to authenticated using (
  parent_user_id = auth.uid()
  or ((public.has_role(auth.uid(), 'dir') or public.has_role(auth.uid(), 'direction') or public.has_role(auth.uid(), 'surv'))
    and etablissement_id = public.current_etablissement_id())
);
create policy sanctions_lire on public.sanctions for select to authenticated using (
  ((public.has_role(auth.uid(), 'dir') or public.has_role(auth.uid(), 'direction') or public.has_role(auth.uid(), 'disc'))
    and etablissement_id = public.current_etablissement_id())
  or (public.has_role(auth.uid(), 'parent') and public.peut_voir_eleve(student_id))
);
