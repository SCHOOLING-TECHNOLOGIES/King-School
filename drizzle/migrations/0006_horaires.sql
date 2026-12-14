-- Grille hebdomadaire : jours, numéros de période et heures restent modifiables.
alter table public.matieres add constraint matieres_id_classe_ecole_unique unique (id, classe_id, etablissement_id);

create table public.horaires_cours (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  classe_id uuid not null,
  matiere_id uuid not null,
  professeur_id uuid references public.profiles(id) on delete set null,
  jour smallint not null check (jour between 1 and 7),
  periode integer not null check (periode between 1 and 24),
  heure_debut time,
  heure_fin time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (classe_id, etablissement_id) references public.classes(id, etablissement_id) on delete cascade,
  foreign key (matiere_id, classe_id, etablissement_id) references public.matieres(id, classe_id, etablissement_id) on delete cascade,
  check ((heure_debut is null and heure_fin is null) or (heure_debut is not null and heure_fin is not null and heure_fin > heure_debut)),
  unique (classe_id, jour, periode)
);
create unique index horaires_professeur_creneau_unique on public.horaires_cours(professeur_id, jour, periode)
  where professeur_id is not null;
create index horaires_ecole_jour_classe_idx on public.horaires_cours(etablissement_id, classe_id, jour, periode);
create trigger horaires_cours_set_updated_at before update on public.horaires_cours
  for each row execute function public.set_updated_at();

create or replace function public.sync_horaire_professeur()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.professeur_id is distinct from old.professeur_id then
    update public.horaires_cours set professeur_id = new.professeur_id where matiere_id = new.id;
  end if;
  return new;
end
$$;
revoke execute on function public.sync_horaire_professeur() from public, anon, authenticated;
create trigger matiere_professeur_horaires_sync after update of professeur_id on public.matieres
  for each row execute function public.sync_horaire_professeur();

create or replace function public.peut_voir_horaires(_classe_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.classes c
    join public.user_roles ur on ur.etablissement_id = c.etablissement_id and ur.user_id = auth.uid()
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = c.etablissement_id
    where c.id = _classe_id and p.actif and e.actif and (
      ur.role in ('dir','direction','disc','surv')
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
revoke execute on function public.peut_voir_horaires(uuid) from public, anon;
grant execute on function public.peut_voir_horaires(uuid) to authenticated, service_role;
grant select on public.horaires_cours to authenticated;
grant all on public.horaires_cours to service_role;
alter table public.horaires_cours enable row level security;
create policy horaires_lire_perimetre on public.horaires_cours
  for select to authenticated using (public.peut_voir_horaires(classe_id));
