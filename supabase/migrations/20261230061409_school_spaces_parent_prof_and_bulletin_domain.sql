
alter table public.user_roles
  drop constraint if exists user_roles_ecole_selon_role;
alter table public.user_roles
  add constraint user_roles_ecole_selon_role
  check ((role in ('plateforme','minedu_admin')) = (etablissement_id is null));

create table if not exists public.roles_attribues (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  etablissement_id uuid references public.etablissements(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint roles_attribues_ecole_selon_role
    check ((role in ('plateforme','minedu_admin')) = (etablissement_id is null))
);
create unique index if not exists roles_attribues_unique_ecole_idx
  on public.roles_attribues(user_id, role, etablissement_id) where etablissement_id is not null;
create unique index if not exists roles_attribues_unique_global_idx
  on public.roles_attribues(user_id, role) where etablissement_id is null;
create index if not exists roles_attribues_compte_idx
  on public.roles_attribues(user_id, etablissement_id, role);

insert into public.roles_attribues(user_id, role, etablissement_id)
select user_id, role, etablissement_id from public.user_roles
where not exists (
  select 1 from public.roles_attribues r
  where r.user_id = user_roles.user_id
    and r.role = user_roles.role
    and r.etablissement_id is not distinct from user_roles.etablissement_id
);

revoke all on public.roles_attribues from public, anon, authenticated;
grant select on public.roles_attribues to authenticated;
grant all on public.roles_attribues to service_role;
alter table public.roles_attribues enable row level security;
drop policy if exists roles_attribues_lire_les_siens on public.roles_attribues;
create policy roles_attribues_lire_les_siens on public.roles_attribues
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.controler_role_attribue()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('roles:' || new.user_id::text || ':' || coalesce(new.etablissement_id::text, 'global'), 0));
  if new.role in ('plateforme','minedu_admin') then
    if new.etablissement_id is not null then
      raise exception 'COMPTE: Ce rôle doit être global.';
    end if;
  elsif new.etablissement_id is null then
    raise exception 'COMPTE: Un rôle d''établissement doit être rattaché à une école.';
  end if;

  if exists (
    select 1 from public.roles_attribues r
    where r.user_id = new.user_id
      and r.etablissement_id is not distinct from new.etablissement_id
      and r.role <> new.role
      and not (
        (new.role = 'parent' and r.role::text in ('dir','direction','admin','disc','prof','caisse','surv'))
        or (r.role = 'parent' and new.role::text in ('dir','direction','admin','disc','prof','caisse','surv'))
        or (new.role = 'admin' and r.role = 'direction')
        or (new.role = 'direction' and r.role = 'admin')
      )
  ) then
    raise exception 'COMPTE: Ces rôles ne peuvent pas être réunis dans le même espace.';
  end if;
  return new;
end $$;
revoke all on function public.controler_role_attribue() from public, anon, authenticated;
drop trigger if exists roles_attribues_controle on public.roles_attribues;
create trigger roles_attribues_controle
  before insert or update on public.roles_attribues
  for each row execute function public.controler_role_attribue();

create or replace function public.controler_role_actif()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('roles:' || new.user_id::text || ':' || coalesce(new.etablissement_id::text, 'global'), 0));
  if tg_op = 'INSERT' then
    insert into public.roles_attribues(user_id, role, etablissement_id)
    select new.user_id, new.role, new.etablissement_id
    where not exists (
      select 1 from public.roles_attribues r
      where r.user_id = new.user_id and r.role = new.role
        and r.etablissement_id is not distinct from new.etablissement_id
    );
  end if;
  if not exists (
    select 1 from public.roles_attribues r
    where r.user_id = new.user_id and r.role = new.role
      and r.etablissement_id is not distinct from new.etablissement_id
  ) then
    raise exception 'COMPTE: Ce rôle n''est pas attribué à ce compte dans cette école.';
  end if;
  return new;
end $$;
revoke all on function public.controler_role_actif() from public, anon, authenticated;
drop trigger if exists user_roles_controle on public.user_roles;
create trigger user_roles_controle
  before insert or update on public.user_roles
  for each row execute function public.controler_role_actif();

drop function if exists public.choisir_role_actif(uuid, public.app_role);
create or replace function public.choisir_role_actif(
  _user_id uuid, _role public.app_role, _etablissement_id uuid
)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_nom text;
  v_avant public.app_role;
  v_avant_ecole uuid;
  v_ecole_nom text;
begin
  if auth.uid() is not null and auth.uid() <> _user_id then
    raise exception 'COMPTE: Action non autorisée.';
  end if;

  select p.nom into v_nom from public.profiles p
    where p.id = _user_id and p.actif;
  if not found then
    raise exception 'COMPTE: Votre compte n''a plus accès à cette action.';
  end if;

  if not exists (
    select 1 from public.roles_attribues r
    left join public.etablissements e on e.id = r.etablissement_id
    where r.user_id = _user_id and r.role = _role
      and r.etablissement_id is not distinct from _etablissement_id
      and (r.etablissement_id is null or e.actif)
  ) then
    raise exception 'COMPTE: Cet espace ne vous est pas attribué ou votre école est suspendue.';
  end if;

  select role, etablissement_id into v_avant, v_avant_ecole
    from public.user_roles where user_id = _user_id for update;
  if not found then
    raise exception 'COMPTE: Votre compte n''est pas configuré.';
  end if;
  if v_avant = _role and v_avant_ecole is not distinct from _etablissement_id then
    return;
  end if;

  update public.user_roles
    set role = _role, etablissement_id = _etablissement_id
    where user_id = _user_id;

  if _etablissement_id is not null then
    select nom into v_ecole_nom from public.etablissements where id = _etablissement_id;
  else
    v_ecole_nom := null;
  end if;

  insert into public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, avant, apres)
  values (
    _etablissement_id, _user_id, v_nom, 'Espace actif changé', v_nom,
    jsonb_build_object('role', v_avant, 'etablissement_id', v_avant_ecole),
    jsonb_build_object('role', _role, 'etablissement_id', _etablissement_id, 'etablissement', v_ecole_nom)
  );
end $$;
revoke all on function public.choisir_role_actif(uuid, public.app_role, uuid) from public, anon, authenticated;
grant execute on function public.choisir_role_actif(uuid, public.app_role, uuid) to service_role;

create or replace function public.definir_roles_compte(
  _acteur_id uuid, _cible_id uuid, _roles public.app_role[]
)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_acteur text;
  v_ecole uuid;
  v_cible text;
  v_role_actif public.app_role;
  v_ecole_active uuid;
  v_avant jsonb;
begin
  select p.nom, ur.etablissement_id into v_acteur, v_ecole
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = ur.etablissement_id
    where ur.user_id = _acteur_id and ur.role = 'dir' and p.actif and e.actif;
  if not found or _acteur_id = _cible_id then
    raise exception 'COMPTE: Action non autorisée pour votre profil.';
  end if;
  if coalesce(cardinality(_roles), 0) = 0 then
    raise exception 'COMPTE: Gardez au moins un rôle.';
  end if;
  if exists (
    select 1 from unnest(_roles) r
    where r is null or r::text not in ('direction','admin','disc','prof','caisse','surv','parent')
  ) then
    raise exception 'COMPTE: Ces rôles ne peuvent pas être attribués par le Préfet.';
  end if;
  if (
    (select count(*) from unnest(_roles) r where r <> 'parent') > 2
    or (
      (select count(*) from unnest(_roles) r where r <> 'parent') = 2
      and not ('admin' = any(_roles) and 'direction' = any(_roles))
    )
  ) then
    raise exception 'COMPTE: Le cumul professionnel autorisé est DA + DE ; Parent peut s''y ajouter.';
  end if;
  if (select count(*) from unnest(_roles)) <> (select count(distinct r) from unnest(_roles) r) then
    raise exception 'COMPTE: Un rôle est sélectionné en double.';
  end if;

  select p.nom into v_cible from public.profiles p
    where p.id = _cible_id and p.actif;
  if not found or not exists (
    select 1 from public.roles_attribues r
    where r.user_id = _cible_id and r.etablissement_id = v_ecole
  ) then
    raise exception 'COMPTE: Ce compte n''appartient pas à votre école.';
  end if;

  select role, etablissement_id into v_role_actif, v_ecole_active
    from public.user_roles where user_id = _cible_id for update;
  select coalesce(jsonb_agg(role order by role), '[]'::jsonb) into v_avant
    from public.roles_attribues
    where user_id = _cible_id and etablissement_id = v_ecole;

  delete from public.roles_attribues
    where user_id = _cible_id and etablissement_id = v_ecole
      and not (role = any(_roles));

  insert into public.roles_attribues(user_id, role, etablissement_id)
    select _cible_id, r, v_ecole from unnest(_roles) r
    where not exists (
      select 1 from public.roles_attribues existing
      where existing.user_id = _cible_id and existing.role = r
        and existing.etablissement_id = v_ecole
    );

  if v_ecole_active = v_ecole and not (v_role_actif = any(_roles)) then
    update public.user_roles set role = _roles[1]
      where user_id = _cible_id;
  end if;

  insert into public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, avant, apres)
    values (v_ecole, _acteur_id, v_acteur, 'Rôles du compte modifiés', v_cible,
      jsonb_build_object('roles', v_avant), jsonb_build_object('roles', to_jsonb(_roles)));
end $$;
revoke all on function public.definir_roles_compte(uuid, uuid, public.app_role[]) from public, anon, authenticated;
grant execute on function public.definir_roles_compte(uuid, uuid, public.app_role[]) to service_role;

alter table public.matieres
  add column if not exists domaine text not null default 'Autres branches';
