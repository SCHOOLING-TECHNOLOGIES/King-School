-- HISTORIQUE — NE PAS EXÉCUTER.
-- Ce script précède l'amendement V2.1 du 30 décembre 2026 et n'inclut pas
-- le modèle Parent multi-espaces ni les appartenances par établissement.
-- Référence actuelle : 12a_app_role_enum_extend.sql puis
-- 12b_multi_spaces_parent_and_matiere_domain.sql.
-- PROPOSITION : non appliquée à Supabase. Rôles métier cumulables au sein d'une école.
-- user_roles garde une seule ligne par compte : le rôle ACTIF. Toutes les politiques RLS et
-- fonctions existantes restent donc valables et ne voient jamais que ce rôle.
-- roles_attribues contient l'ensemble des rôles entre lesquels le compte peut choisir.

alter table public.user_roles drop constraint user_roles_ecole_selon_role;
alter table public.user_roles add constraint user_roles_ecole_selon_role
  check ((role in ('plateforme','minedu_admin')) = (etablissement_id is null));

create table public.roles_attribues (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  etablissement_id uuid references public.etablissements(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, role),
  constraint roles_attribues_ecole_selon_role
    check ((role in ('plateforme','minedu_admin')) = (etablissement_id is null))
);
create index roles_attribues_ecole_role_idx on public.roles_attribues(etablissement_id, role);
revoke all on public.roles_attribues from public, anon, authenticated;
grant select on public.roles_attribues to authenticated;
grant all on public.roles_attribues to service_role;
alter table public.roles_attribues enable row level security;
create policy roles_attribues_lire_les_siens on public.roles_attribues
  for select to authenticated using (user_id = (select auth.uid()));

insert into public.roles_attribues(user_id, role, etablissement_id)
  select user_id, role, etablissement_id from public.user_roles;

-- Parent, Ministère, Plateforme et Préfet restent des comptes à rôle unique.
create or replace function public.controler_role_attribue()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('roles:' || new.user_id::text, 0));
  if exists (
    select 1 from public.roles_attribues r
    where r.user_id = new.user_id and r.role <> new.role and (
      r.etablissement_id is distinct from new.etablissement_id
      or new.role::text not in ('direction','admin','disc','prof','caisse','surv')
      or r.role::text not in ('direction','admin','disc','prof','caisse','surv')
    )
  ) then
    raise exception 'COMPTE: Ces rôles ne peuvent pas être réunis sur un même compte.';
  end if;
  return new;
end $$;
revoke all on function public.controler_role_attribue() from public, anon, authenticated;
create trigger roles_attribues_controle before insert or update on public.roles_attribues
  for each row execute function public.controler_role_attribue();

-- Créer un compte attribue son premier rôle ; le rôle actif est toujours un rôle attribué.
create or replace function public.controler_role_actif()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if tg_op = 'INSERT' then
    insert into public.roles_attribues(user_id, role, etablissement_id)
      values (new.user_id, new.role, new.etablissement_id)
      on conflict (user_id, role) do nothing;
  end if;
  if not exists (
    select 1 from public.roles_attribues r where r.user_id = new.user_id and r.role = new.role
      and r.etablissement_id is not distinct from new.etablissement_id
  ) then
    raise exception 'COMPTE: Ce rôle n''est pas attribué à ce compte.';
  end if;
  return new;
end $$;
revoke all on function public.controler_role_actif() from public, anon, authenticated;
create trigger user_roles_controle before insert or update on public.user_roles
  for each row execute function public.controler_role_actif();

-- Le titulaire choisit son rôle actif parmi ceux qui lui sont attribués.
create or replace function public.choisir_role_actif(_user_id uuid, _role public.app_role)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare v_nom text; v_ecole uuid; v_avant public.app_role;
begin
  select ur.role, ur.etablissement_id, p.nom into v_avant, v_ecole, v_nom
    from public.user_roles ur join public.profiles p on p.id = ur.user_id
    left join public.etablissements e on e.id = ur.etablissement_id
    where ur.user_id = _user_id and p.actif and (ur.etablissement_id is null or e.actif)
    for update of ur;
  if not found then raise exception 'COMPTE: Votre compte n''a plus accès à cette action.'; end if;
  if v_avant = _role then return; end if;
  update public.user_roles set role = _role where user_id = _user_id;
  insert into public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, avant, apres)
    values (v_ecole, _user_id, v_nom, 'Rôle actif changé', v_nom,
      jsonb_build_object('role', v_avant), jsonb_build_object('role', _role));
end $$;

-- Le Préfet définit en une seule opération les rôles d'un compte de son école.
create or replace function public.definir_roles_compte(_acteur_id uuid, _cible_id uuid, _roles public.app_role[])
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare v_acteur text; v_ecole uuid; v_cible text; v_actif public.app_role; v_avant jsonb;
begin
  select p.nom, ur.etablissement_id into v_acteur, v_ecole
    from public.user_roles ur join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = ur.etablissement_id
    where ur.user_id = _acteur_id and ur.role = 'dir' and p.actif and e.actif;
  if not found or _acteur_id = _cible_id then
    raise exception 'COMPTE: Action non autorisée pour votre profil.';
  end if;
  if coalesce(cardinality(_roles), 0) = 0 then raise exception 'COMPTE: Gardez au moins un rôle.'; end if;
  if exists (select 1 from unnest(_roles) r where r is null or r::text not in ('direction','admin','disc','prof','caisse','surv')) then
    raise exception 'COMPTE: Ces rôles ne peuvent pas être réunis sur un même compte.';
  end if;
  select ur.role, p.nom into v_actif, v_cible
    from public.user_roles ur join public.profiles p on p.id = ur.user_id
    where ur.user_id = _cible_id and ur.etablissement_id = v_ecole
      and ur.role::text in ('direction','admin','disc','prof','caisse','surv')
    for update of ur;
  if not found then raise exception 'COMPTE: Les rôles de ce compte ne peuvent pas être modifiés.'; end if;
  select jsonb_agg(role order by role) into v_avant from public.roles_attribues where user_id = _cible_id;
  insert into public.roles_attribues(user_id, role, etablissement_id)
    select distinct _cible_id, r, v_ecole from unnest(_roles) r on conflict (user_id, role) do nothing;
  if not (v_actif = any(_roles)) then
    update public.user_roles set role = _roles[1] where user_id = _cible_id;
  end if;
  delete from public.roles_attribues where user_id = _cible_id and not (role = any(_roles));
  insert into public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, avant, apres)
    values (v_ecole, _acteur_id, v_acteur, 'Rôles du compte modifiés', v_cible,
      jsonb_build_object('roles', v_avant), jsonb_build_object('roles', to_jsonb(_roles)));
end $$;
revoke all on function public.choisir_role_actif(uuid, public.app_role) from public, anon, authenticated;
revoke all on function public.definir_roles_compte(uuid, uuid, public.app_role[]) from public, anon, authenticated;
grant execute on function public.choisir_role_actif(uuid, public.app_role) to service_role;
grant execute on function public.definir_roles_compte(uuid, uuid, public.app_role[]) to service_role;

-- Le Directeur administratif lit élèves et classes, jamais les notes, la discipline ou la caisse.
create or replace function private.peut_voir_classe(_classe_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.classes c
    join public.user_roles ur on ur.etablissement_id = c.etablissement_id and ur.user_id = auth.uid()
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = c.etablissement_id
    where c.id = _classe_id and p.actif and e.actif and (
      ur.role in ('dir','direction','admin','disc','caisse','surv')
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
create or replace function private.peut_voir_eleve(_eleve_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.students s
    join public.user_roles ur on ur.etablissement_id = s.etablissement_id and ur.user_id = auth.uid()
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = s.etablissement_id
    where s.id = _eleve_id and p.actif and e.actif and (
      ur.role in ('dir','direction','admin','disc','caisse','surv')
      or (ur.role = 'prof' and exists (
        select 1 from public.matieres m where m.classe_id = s.classe_id and m.professeur_id = ur.user_id
      ))
      or (ur.role = 'parent' and exists (
        select 1 from public.student_parents sp where sp.student_id = s.id and sp.parent_user_id = ur.user_id
      ))
    )
  )
$$;
notify pgrst, 'reload schema';
