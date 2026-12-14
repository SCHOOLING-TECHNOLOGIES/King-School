-- Phase 6 : convocations visibles par l'école concernée et les parents de l'élève.
create table public.convocations (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  student_id uuid not null,
  motif text not null check (char_length(btrim(motif)) between 3 and 160),
  message text not null check (char_length(btrim(message)) between 3 and 1200),
  date_convocation date not null,
  statut text not null default 'nouvelle' check (statut in ('nouvelle','consultee','cloturee')),
  auteur_id uuid not null references public.profiles(id),
  consultee_le timestamptz,
  cloturee_le timestamptz,
  cloturee_par uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete restrict
);
create index convocations_ecole_statut_date_idx on public.convocations(etablissement_id, statut, date_convocation desc);
create index convocations_eleve_date_idx on public.convocations(student_id, date_convocation desc);
create trigger convocations_set_updated_at before update on public.convocations
  for each row execute function public.set_updated_at();

create or replace function public.peut_voir_convocation(_eleve_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.students s
    join public.user_roles ur on ur.etablissement_id = s.etablissement_id and ur.user_id = auth.uid()
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = s.etablissement_id
    where s.id = _eleve_id and p.actif and e.actif and (
      ur.role in ('dir','direction','disc')
      or (ur.role = 'parent' and exists (
        select 1 from public.student_parents sp
        where sp.student_id = s.id and sp.parent_user_id = auth.uid()
      ))
    )
  )
$$;
revoke execute on function public.peut_voir_convocation(uuid) from public, anon;
grant execute on function public.peut_voir_convocation(uuid) to authenticated, service_role;
grant select on public.convocations to authenticated;
grant all on public.convocations to service_role;
alter table public.convocations enable row level security;
create policy convocations_lire_autorisees on public.convocations
  for select to authenticated using (public.peut_voir_convocation(student_id));
