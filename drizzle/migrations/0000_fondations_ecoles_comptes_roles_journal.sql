create type public.app_role as enum ('plateforme','dir','direction','disc','prof','caisse','surv','parent');

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end
$$;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- Écoles
create table public.etablissements (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(btrim(nom)) between 2 and 120),
  ville text not null default '' check (char_length(ville) <= 80),
  annee_scolaire text not null default '2026-2027' check (char_length(annee_scolaire) between 4 and 20),
  taux_usd_cdf numeric(12,2) not null default 2800 check (taux_usd_cdf > 0),
  taux_date date not null default current_date,
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.etablissements to authenticated;
grant all on public.etablissements to service_role;
alter table public.etablissements enable row level security;
create trigger etablissements_set_updated_at before update on public.etablissements
  for each row execute function public.set_updated_at();

-- Comptes (sans rôle : les rôles vivent dans user_roles)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 2 and 120),
  telephone text not null unique check (telephone ~ '^\+[1-9][0-9]{7,14}$'),
  actif boolean not null default true,
  doit_changer_mdp boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Rôles : un rôle par compte, rattaché à une école (sauf plateforme)
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role public.app_role not null,
  etablissement_id uuid references public.etablissements(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint user_roles_ecole_selon_role check ((role = 'plateforme') = (etablissement_id is null))
);
create index user_roles_etablissement_role_idx on public.user_roles (etablissement_id, role);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

-- Journal d'audit (écrit uniquement par le serveur, jamais modifié)
create table public.journal (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid references public.etablissements(id) on delete cascade,
  auteur_id uuid,
  auteur_nom text not null,
  action text not null check (char_length(action) between 1 and 200),
  cible text,
  avant jsonb,
  apres jsonb,
  created_at timestamptz not null default now()
);
create index journal_etablissement_date_idx on public.journal (etablissement_id, created_at desc);
create index journal_auteur_date_idx on public.journal (auteur_id, created_at desc);
grant select on public.journal to authenticated;
grant all on public.journal to service_role;
alter table public.journal enable row level security;

-- Fonctions de contrôle (SECURITY DEFINER pour éviter la récursion RLS)
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    left join public.etablissements e on e.id = ur.etablissement_id
    where ur.user_id = _user_id
      and ur.role = _role
      and p.actif
      and (ur.etablissement_id is null or e.actif)
  )
$$;

create or replace function public.current_etablissement_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select ur.etablissement_id
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  join public.etablissements e on e.id = ur.etablissement_id
  where ur.user_id = auth.uid()
    and p.actif
    and e.actif
$$;

revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
revoke execute on function public.current_etablissement_id() from public, anon;
grant execute on function public.current_etablissement_id() to authenticated, service_role;

-- Politiques (lecture seule pour les comptes connectés)
create policy "Lire son école, ou toutes pour la plateforme"
on public.etablissements for select to authenticated
using (
  id = (select public.current_etablissement_id())
  or (select public.has_role((select auth.uid()), 'plateforme'))
);

create policy "Lire son rôle, ceux de son école (préfet), les préfets (plateforme)"
on public.user_roles for select to authenticated
using (
  user_id = (select auth.uid())
  or ((select public.has_role((select auth.uid()), 'dir')) and etablissement_id = (select public.current_etablissement_id()))
  or ((select public.has_role((select auth.uid()), 'plateforme')) and role = 'dir')
);

create policy "Lire sa fiche et celles des comptes dont on voit le rôle"
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or id in (select ur.user_id from public.user_roles ur)
);

create policy "Lire le journal de son école (préfet) ou ses propres actions (plateforme)"
on public.journal for select to authenticated
using (
  ((select public.has_role((select auth.uid()), 'dir')) and etablissement_id = (select public.current_etablissement_id()))
  or ((select public.has_role((select auth.uid()), 'plateforme')) and auteur_id = (select auth.uid()))
);

-- École fictive de démonstration
insert into public.etablissements (id, nom, ville, annee_scolaire, taux_usd_cdf, taux_date)
values ('00000000-0000-4000-8000-000000000001', 'Complexe Scolaire Lumière (démonstration)', 'Kinshasa', '2026-2027', 2800, '2026-12-01');