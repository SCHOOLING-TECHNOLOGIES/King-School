-- Phase 2 : classes, matières, élèves et rattachement des parents.
-- Toutes les lectures restent limitées à l'école et au rôle connecté.

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  annee_scolaire text not null,
  niveau text not null check (char_length(btrim(niveau)) between 2 and 40),
  section text not null default 'A' check (char_length(btrim(section)) between 1 and 8),
  titulaire_id uuid references public.profiles(id) on delete set null,
  frais_usd numeric(12,2) not null default 0 check (frais_usd >= 0),
  archivee boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (etablissement_id, annee_scolaire, niveau, section),
  unique (id, etablissement_id)
);
create index classes_ecole_annee_idx on public.classes(etablissement_id, annee_scolaire, archivee, niveau, section);
create trigger classes_set_updated_at before update on public.classes
  for each row execute function public.set_updated_at();

create table public.matieres (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  classe_id uuid not null,
  nom text not null check (char_length(btrim(nom)) between 2 and 80),
  coefficient numeric(6,2) not null default 1 check (coefficient > 0),
  professeur_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (classe_id, etablissement_id) references public.classes(id, etablissement_id) on delete cascade,
  unique (classe_id, nom)
);
create index matieres_professeur_idx on public.matieres(etablissement_id, professeur_id, classe_id);
create trigger matieres_set_updated_at before update on public.matieres
  for each row execute function public.set_updated_at();

create table public.students (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  classe_id uuid,
  matricule text not null,
  nom text not null check (char_length(btrim(nom)) between 2 and 80),
  postnom text not null default '' check (char_length(postnom) <= 80),
  prenom text not null check (char_length(btrim(prenom)) between 2 and 80),
  date_naissance date,
  sexe text check (sexe in ('F', 'M')),
  adresse text not null default '' check (char_length(adresse) <= 240),
  photo_url text,
  archive boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (classe_id, etablissement_id) references public.classes(id, etablissement_id) on delete restrict,
  unique (etablissement_id, matricule),
  unique (id, etablissement_id)
);
create index students_ecole_classe_idx on public.students(etablissement_id, classe_id, archive, nom, prenom);
create trigger students_set_updated_at before update on public.students
  for each row execute function public.set_updated_at();

create table public.student_parents (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  student_id uuid not null,
  parent_user_id uuid not null references public.profiles(id) on delete cascade,
  lien text not null default 'Parent' check (char_length(btrim(lien)) between 2 and 40),
  created_at timestamptz not null default now(),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete cascade,
  unique (student_id, parent_user_id)
);
create index student_parents_parent_idx on public.student_parents(parent_user_id, etablissement_id);

create table public.student_changements (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  student_id uuid not null,
  ancienne_classe_id uuid,
  nouvelle_classe_id uuid,
  auteur_id uuid references public.profiles(id) on delete set null,
  motif text not null default '' check (char_length(motif) <= 240),
  created_at timestamptz not null default now(),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete cascade,
  foreign key (ancienne_classe_id, etablissement_id) references public.classes(id, etablissement_id) on delete restrict,
  foreign key (nouvelle_classe_id, etablissement_id) references public.classes(id, etablissement_id) on delete restrict
);
create index student_changements_eleve_date_idx on public.student_changements(student_id, created_at desc);

-- Matricule séquentiel par école, atomique en cas de créations simultanées.
create table public.student_counters (
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  annee smallint not null,
  dernier_numero integer not null default 0 check (dernier_numero between 0 and 9999),
  primary key (etablissement_id, annee)
);
revoke all on public.student_counters from public, anon, authenticated;
grant all on public.student_counters to service_role;

create or replace function public.prochain_matricule(_etablissement_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_annee smallint := (extract(year from current_date)::integer % 100)::smallint;
  v_numero integer;
begin
  insert into public.student_counters(etablissement_id, annee, dernier_numero)
  values (_etablissement_id, v_annee, 1)
  on conflict (etablissement_id, annee)
  do update set dernier_numero = student_counters.dernier_numero + 1
  returning dernier_numero into v_numero;
  if v_numero > 9999 then raise exception 'Limite annuelle de matricules atteinte'; end if;
  return 'KS-' || lpad(v_annee::text, 2, '0') || '-' || lpad(v_numero::text, 4, '0');
end;
$$;
revoke execute on function public.prochain_matricule(uuid) from public, anon, authenticated;
grant execute on function public.prochain_matricule(uuid) to service_role;

create or replace function public.peut_gerer_scolarite(_etablissement_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = ur.etablissement_id
    where ur.user_id = auth.uid() and ur.role = 'dir'
      and ur.etablissement_id = _etablissement_id and p.actif and e.actif
  )
$$;

create or replace function public.peut_voir_classe(_classe_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.classes c
    join public.user_roles ur on ur.etablissement_id = c.etablissement_id and ur.user_id = auth.uid()
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = c.etablissement_id
    where c.id = _classe_id and p.actif and e.actif and (
      ur.role in ('dir','direction','disc','caisse','surv')
      or (ur.role = 'prof' and exists (
        select 1 from public.matieres m where m.classe_id = c.id and m.professeur_id = ur.user_id
      ))
      or (ur.role = 'parent' and exists (
        select 1 from public.students s join public.student_parents sp on sp.student_id = s.id
        where s.classe_id = c.id and sp.parent_user_id = ur.user_id
      ))
    )
  )
$$;

create or replace function public.peut_voir_eleve(_eleve_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.students s
    join public.user_roles ur on ur.etablissement_id = s.etablissement_id and ur.user_id = auth.uid()
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = s.etablissement_id
    where s.id = _eleve_id and p.actif and e.actif and (
      ur.role in ('dir','direction','disc','caisse','surv')
      or (ur.role = 'prof' and exists (
        select 1 from public.matieres m where m.classe_id = s.classe_id and m.professeur_id = ur.user_id
      ))
      or (ur.role = 'parent' and exists (
        select 1 from public.student_parents sp where sp.student_id = s.id and sp.parent_user_id = ur.user_id
      ))
    )
  )
$$;

revoke execute on function public.peut_gerer_scolarite(uuid) from public, anon;
revoke execute on function public.peut_voir_classe(uuid) from public, anon;
revoke execute on function public.peut_voir_eleve(uuid) from public, anon;
grant execute on function public.peut_gerer_scolarite(uuid) to authenticated, service_role;
grant execute on function public.peut_voir_classe(uuid) to authenticated, service_role;
grant execute on function public.peut_voir_eleve(uuid) to authenticated, service_role;

grant select on public.classes, public.matieres, public.students, public.student_parents, public.student_changements to authenticated;
grant all on public.classes, public.matieres, public.students, public.student_parents, public.student_changements to service_role;

alter table public.classes enable row level security;
alter table public.matieres enable row level security;
alter table public.students enable row level security;
alter table public.student_parents enable row level security;
alter table public.student_changements enable row level security;

create policy classes_lire_perimetre on public.classes for select to authenticated using (public.peut_voir_classe(id));
create policy classes_gerer_prefet on public.classes for all to authenticated using (public.peut_gerer_scolarite(etablissement_id)) with check (public.peut_gerer_scolarite(etablissement_id));
create policy matieres_lire_classe on public.matieres for select to authenticated using (public.peut_voir_classe(classe_id));
create policy matieres_gerer_prefet on public.matieres for all to authenticated using (public.peut_gerer_scolarite(etablissement_id)) with check (public.peut_gerer_scolarite(etablissement_id));
create policy students_lire_perimetre on public.students for select to authenticated using (public.peut_voir_eleve(id));
create policy students_gerer_prefet on public.students for all to authenticated using (public.peut_gerer_scolarite(etablissement_id)) with check (public.peut_gerer_scolarite(etablissement_id));
create policy student_parents_lire on public.student_parents for select to authenticated using (
  parent_user_id = auth.uid()
  or public.peut_gerer_scolarite(etablissement_id)
  or (public.has_role(auth.uid(), 'direction') and etablissement_id = public.current_etablissement_id())
);
create policy student_parents_gerer_prefet on public.student_parents for all to authenticated using (public.peut_gerer_scolarite(etablissement_id)) with check (public.peut_gerer_scolarite(etablissement_id));
create policy student_changements_lire on public.student_changements for select to authenticated using (
  public.peut_gerer_scolarite(etablissement_id)
  or (public.has_role(auth.uid(), 'direction') and etablissement_id = public.current_etablissement_id())
  or public.peut_voir_eleve(student_id)
);
create policy student_changements_gerer_prefet on public.student_changements for all to authenticated using (public.peut_gerer_scolarite(etablissement_id)) with check (public.peut_gerer_scolarite(etablissement_id));
