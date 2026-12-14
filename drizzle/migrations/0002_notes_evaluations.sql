-- Phase 3 : trois périodes configurables, évaluations, notes et publication contrôlée.
create table public.periodes_scolaires (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  annee_scolaire text not null,
  trimestre smallint not null check (trimestre between 1 and 3),
  date_debut date,
  date_fin date,
  publiee boolean not null default false,
  publiee_par uuid references public.profiles(id) on delete set null,
  publiee_le timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (etablissement_id, annee_scolaire, trimestre),
  unique (id, etablissement_id),
  check ((date_debut is null and date_fin is null) or (date_debut is not null and date_fin is not null and date_debut < date_fin))
);
create index periodes_ecole_annee_idx on public.periodes_scolaires(etablissement_id, annee_scolaire, trimestre);
create trigger periodes_set_updated_at before update on public.periodes_scolaires
  for each row execute function public.set_updated_at();

insert into public.periodes_scolaires(etablissement_id, annee_scolaire, trimestre)
select e.id, e.annee_scolaire, t.trimestre
from public.etablissements e cross join generate_series(1, 3) as t(trimestre)
on conflict (etablissement_id, annee_scolaire, trimestre) do nothing;

create table public.evaluations (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  classe_id uuid not null,
  periode_id uuid not null,
  matiere_id uuid not null,
  titre text not null check (char_length(btrim(titre)) between 2 and 120),
  type text not null check (type in ('interrogation','devoir','dictee','composition','travail_pratique','autre')),
  bareme numeric(7,2) not null check (bareme > 0),
  date_evaluation date not null,
  statut text not null default 'saisie' check (statut in ('saisie','a_valider','a_corriger','validee')),
  motif_retour text not null default '' check (char_length(motif_retour) <= 500),
  validee_par uuid references public.profiles(id) on delete set null,
  validee_le timestamptz,
  auteur_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (classe_id, etablissement_id) references public.classes(id, etablissement_id) on delete restrict,
  foreign key (periode_id, etablissement_id) references public.periodes_scolaires(id, etablissement_id) on delete restrict,
  foreign key (matiere_id) references public.matieres(id) on delete restrict
);
create index evaluations_classe_periode_idx on public.evaluations(etablissement_id, classe_id, periode_id, date_evaluation desc);
create index evaluations_matiere_idx on public.evaluations(matiere_id, date_evaluation desc);
create trigger evaluations_set_updated_at before update on public.evaluations
  for each row execute function public.set_updated_at();

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  evaluation_id uuid not null references public.evaluations(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  valeur numeric(7,2) not null check (valeur >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (evaluation_id, student_id)
);
create index notes_student_eval_idx on public.notes(etablissement_id, student_id, evaluation_id);
create trigger notes_set_updated_at before update on public.notes
  for each row execute function public.set_updated_at();

create or replace function public.verifier_note()
returns trigger language plpgsql set search_path = public as $$
declare
  v_bareme numeric(7,2);
  v_evaluation_ecole uuid;
  v_evaluation_classe uuid;
  v_eleve_ecole uuid;
  v_eleve_classe uuid;
begin
  select e.bareme, e.etablissement_id, e.classe_id
    into v_bareme, v_evaluation_ecole, v_evaluation_classe
    from public.evaluations e where e.id = new.evaluation_id;
  select s.etablissement_id, s.classe_id
    into v_eleve_ecole, v_eleve_classe from public.students s where s.id = new.student_id;
  if v_bareme is null or v_eleve_ecole is null then raise exception 'Évaluation ou élève introuvable'; end if;
  if new.valeur > v_bareme then raise exception 'La note dépasse le barème'; end if;
  if new.etablissement_id <> v_evaluation_ecole or new.etablissement_id <> v_eleve_ecole
     or v_evaluation_classe <> v_eleve_classe then
    raise exception 'Élève et évaluation doivent appartenir à la même classe et à la même école';
  end if;
  return new;
end
$$;
create trigger notes_verifier before insert or update on public.notes
  for each row execute function public.verifier_note();

create table public.notes_log (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  evaluation_id uuid not null references public.evaluations(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  ancienne_valeur numeric(7,2),
  nouvelle_valeur numeric(7,2),
  auteur_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index notes_log_eleve_date_idx on public.notes_log(etablissement_id, student_id, created_at desc);

create or replace function public.peut_gerer_evaluation(_evaluation_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.evaluations ev
    join public.periodes_scolaires ps on ps.id = ev.periode_id
    join public.user_roles ur on ur.user_id = auth.uid() and ur.etablissement_id = ev.etablissement_id
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = ev.etablissement_id
    where ev.id = _evaluation_id and p.actif and e.actif and not ps.publiee and (
      ur.role = 'dir'
      or (ur.role = 'prof' and ev.statut in ('saisie','a_corriger') and exists (
        select 1 from public.matieres m where m.id = ev.matiere_id
          and m.classe_id = ev.classe_id and m.professeur_id = ur.user_id
      ))
    )
  )
$$;

create or replace function public.peut_voir_evaluation(_evaluation_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.evaluations ev
    join public.periodes_scolaires ps on ps.id = ev.periode_id
    join public.user_roles ur on ur.user_id = auth.uid() and ur.etablissement_id = ev.etablissement_id
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = ev.etablissement_id
    where ev.id = _evaluation_id and p.actif and e.actif and (
      ur.role in ('dir','direction')
      or (ur.role = 'prof' and exists (
        select 1 from public.matieres m where m.id = ev.matiere_id
          and m.classe_id = ev.classe_id and m.professeur_id = ur.user_id
      ))
      or (ur.role = 'parent' and ps.publiee and exists (
        select 1 from public.students s join public.student_parents sp on sp.student_id = s.id
        where s.classe_id = ev.classe_id and sp.parent_user_id = ur.user_id
      ))
    )
  )
$$;

revoke execute on function public.peut_gerer_evaluation(uuid) from public, anon;
revoke execute on function public.peut_voir_evaluation(uuid) from public, anon;
grant execute on function public.peut_gerer_evaluation(uuid) to authenticated, service_role;
grant execute on function public.peut_voir_evaluation(uuid) to authenticated, service_role;

grant select on public.periodes_scolaires, public.evaluations, public.notes, public.notes_log to authenticated;
grant all on public.periodes_scolaires, public.evaluations, public.notes, public.notes_log to service_role;
alter table public.periodes_scolaires enable row level security;
alter table public.evaluations enable row level security;
alter table public.notes enable row level security;
alter table public.notes_log enable row level security;

create policy periodes_lire_perimetre on public.periodes_scolaires for select to authenticated using (
  public.peut_gerer_scolarite(etablissement_id)
  or (public.has_role(auth.uid(), 'direction') and etablissement_id = public.current_etablissement_id())
  or (public.has_role(auth.uid(), 'prof') and etablissement_id = public.current_etablissement_id())
  or (public.has_role(auth.uid(), 'parent') and publiee and exists (
    select 1 from public.student_parents sp where sp.etablissement_id = periodes_scolaires.etablissement_id and sp.parent_user_id = auth.uid()
  ))
);
create policy periodes_gerer_prefet on public.periodes_scolaires for all to authenticated
  using (public.peut_gerer_scolarite(etablissement_id)) with check (public.peut_gerer_scolarite(etablissement_id));

create policy evaluations_lire_perimetre on public.evaluations for select to authenticated
  using (public.peut_voir_evaluation(id));
create policy evaluations_gerer_autorises on public.evaluations for all to authenticated
  using (public.peut_gerer_evaluation(id)) with check (public.peut_gerer_evaluation(id));
create policy notes_lire_perimetre on public.notes for select to authenticated using (
  public.peut_voir_evaluation(evaluation_id)
  and (not public.has_role(auth.uid(), 'parent') or exists (
    select 1 from public.student_parents sp where sp.student_id = notes.student_id and sp.parent_user_id = auth.uid()
  ))
);
create policy notes_gerer_autorises on public.notes for all to authenticated
  using (public.peut_gerer_evaluation(evaluation_id)) with check (public.peut_gerer_evaluation(evaluation_id));
create policy notes_log_lire on public.notes_log for select to authenticated using (
  public.has_role(auth.uid(), 'dir')
  or public.has_role(auth.uid(), 'direction')
  or (public.has_role(auth.uid(), 'prof') and public.peut_voir_evaluation(evaluation_id))
);
