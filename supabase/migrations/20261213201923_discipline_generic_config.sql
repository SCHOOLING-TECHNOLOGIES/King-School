begin;

-- Kin School: conduite configurable sur le schéma déjà utilisé par l’application.
-- Les signalements existants restent dans public.incidents; les décisions sont distinctes.

create table public.discipline_settings (
  etablissement_id uuid primary key references public.etablissements(id) on delete cascade,
  points_capital integer not null default 100 check (points_capital between 1 and 2000),
  alert_threshold integer not null default 55 check (alert_threshold between 0 and points_capital),
  updated_at timestamptz not null default now()
);

create table public.discipline_bands (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  code text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  label text not null check (char_length(btrim(label)) between 2 and 80),
  points_min integer not null check (points_min >= 0),
  points_max integer not null check (points_max >= points_min),
  position smallint not null check (position between 1 and 50),
  actif boolean not null default true,
  unique (etablissement_id, id),
  unique (etablissement_id, code),
  unique (etablissement_id, position)
);

create table public.discipline_measures (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 2 and 120),
  parent_notice_required boolean not null default true,
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  unique (etablissement_id, id),
  unique (etablissement_id, label)
);

create table public.discipline_decisions (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null,
  student_id uuid not null,
  periode_id uuid not null,
  incident_id uuid,
  mesure_id uuid not null,
  points_deducted integer not null check (points_deducted > 0),
  motif text not null check (char_length(btrim(motif)) between 3 and 1000),
  parent_visible boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  validated_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  published_by uuid references public.profiles(id) on delete restrict,
  published_at timestamptz,
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete cascade,
  foreign key (periode_id, etablissement_id) references public.periodes_scolaires(id, etablissement_id) on delete restrict,
  foreign key (mesure_id, etablissement_id) references public.discipline_measures(id, etablissement_id) on delete restrict,
  foreign key (incident_id) references public.incidents(id) on delete restrict,
  check ((parent_visible and published_by is not null and published_at is not null)
      or (not parent_visible and published_by is null and published_at is null))
);

create unique index discipline_decisions_incident_unique
  on public.discipline_decisions(incident_id) where incident_id is not null;
create index discipline_decisions_student_period_idx
  on public.discipline_decisions(etablissement_id, student_id, periode_id);

create function public.discipline_validate_band() returns trigger
language plpgsql security definer set search_path = pg_catalog
as $$
declare v_capital integer;
begin
  select points_capital into v_capital from public.discipline_settings where etablissement_id = new.etablissement_id;
  if new.actif and (v_capital is null or new.points_max > v_capital) then
    raise exception 'La borne de mention dépasse le capital de points';
  end if;
  if new.actif and exists (
    select 1 from public.discipline_bands b
    where b.etablissement_id = new.etablissement_id and b.actif and b.id <> new.id
      and int4range(b.points_min, b.points_max, '[]') && int4range(new.points_min, new.points_max, '[]')
  ) then raise exception 'Les intervalles actifs ne peuvent pas se chevaucher'; end if;
  return new;
end $$;
create trigger discipline_band_bounds before insert or update on public.discipline_bands
for each row execute function public.discipline_validate_band();

create function public.discipline_validate_capital() returns trigger
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if exists (select 1 from public.discipline_bands b where b.etablissement_id = new.etablissement_id and b.actif and b.points_max > new.points_capital) then
    raise exception 'Le capital ne peut pas être inférieur à une borne active';
  end if;
  if exists (
    select 1 from public.discipline_decisions d
    join public.periodes_scolaires p on p.id = d.periode_id and p.etablissement_id = d.etablissement_id
    where d.etablissement_id = new.etablissement_id
    group by d.student_id, p.annee_scolaire having sum(d.points_deducted) > new.points_capital
  ) then raise exception 'Le capital ne peut pas passer sous des points déjà retranchés'; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger discipline_capital_bounds before insert or update on public.discipline_settings
for each row execute function public.discipline_validate_capital();

create function public.discipline_guard_decision() returns trigger
language plpgsql security definer set search_path = pg_catalog
as $$
declare v_year text; v_capital integer; v_used integer; v_notice boolean;
begin
  if tg_op = 'DELETE' then raise exception 'Les décisions disciplinaires sont immuables'; end if;
  if tg_op = 'UPDATE' then
    if old.parent_visible or not new.parent_visible
      or new.id is distinct from old.id or new.etablissement_id is distinct from old.etablissement_id
      or new.student_id is distinct from old.student_id or new.periode_id is distinct from old.periode_id
      or new.incident_id is distinct from old.incident_id or new.mesure_id is distinct from old.mesure_id
      or new.points_deducted is distinct from old.points_deducted or new.motif is distinct from old.motif
      or new.created_by is distinct from old.created_by or new.validated_by is distinct from old.validated_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Seule la publication d’une décision interne est autorisée';
    end if;
    new.published_by := auth.uid(); new.published_at := now();
    return new;
  end if;

  if auth.uid() is null or not public.has_role(auth.uid(), 'disc'::public.app_role)
    or new.etablissement_id is distinct from public.current_etablissement_id()
    or new.created_by is distinct from auth.uid() or new.validated_by is distinct from auth.uid() then
    raise exception 'Seul le Directeur de discipline de cet établissement peut valider une décision';
  end if;
  select p.annee_scolaire into v_year from public.periodes_scolaires p
    where p.id = new.periode_id and p.etablissement_id = new.etablissement_id;
  if v_year is null then raise exception 'Période absente ou rattachée à un autre établissement'; end if;
  if new.incident_id is not null and not exists (
    select 1 from public.incidents i where i.id = new.incident_id and i.etablissement_id = new.etablissement_id
      and i.student_id = new.student_id and i.statut = 'valide'
  ) then raise exception 'Le signalement doit être validé et correspondre à cet élève'; end if;
  select parent_notice_required into v_notice from public.discipline_measures m
    where m.id = new.mesure_id and m.etablissement_id = new.etablissement_id and m.actif;
  if v_notice is null then raise exception 'Mesure inactive ou établissement incohérent'; end if;
  perform 1 from public.students s where s.id = new.student_id and s.etablissement_id = new.etablissement_id for update;
  select points_capital into v_capital from public.discipline_settings where etablissement_id = new.etablissement_id;
  select coalesce(sum(d.points_deducted), 0)::integer into v_used
    from public.discipline_decisions d join public.periodes_scolaires p
      on p.id = d.periode_id and p.etablissement_id = d.etablissement_id
    where d.etablissement_id = new.etablissement_id and d.student_id = new.student_id and p.annee_scolaire = v_year;
  if v_capital is null or new.points_deducted > v_capital - v_used then
    raise exception 'La déduction dépasse le capital annuel restant';
  end if;
  if v_notice or new.parent_visible then
    new.parent_visible := true; new.published_by := auth.uid(); new.published_at := now();
  else
    new.parent_visible := false; new.published_by := null; new.published_at := null;
  end if;
  return new;
end $$;
create trigger discipline_decision_guard before insert or update or delete on public.discipline_decisions
for each row execute function public.discipline_guard_decision();

create function public.discipline_publish_decision(p_decision_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'disc'::public.app_role) then
    raise exception 'Publication réservée au Directeur de discipline';
  end if;
  update public.discipline_decisions set parent_visible = true
  where id = p_decision_id and etablissement_id = public.current_etablissement_id() and not parent_visible;
  if not found then raise exception 'Décision absente, déjà publiée ou hors établissement'; end if;
end $$;

create function public.discipline_seed_defaults() returns trigger
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  insert into public.discipline_settings(etablissement_id) values (new.id) on conflict do nothing;
  insert into public.discipline_bands(etablissement_id, code, label, points_min, points_max, position) values
    (new.id,'excellent','Excellente conduite',0,0,1),
    (new.id,'very_good','Très bonne conduite',10,30,2),
    (new.id,'good','Bonne conduite',35,50,3),
    (new.id,'mediocre','Conduite médiocre',55,75,4),
    (new.id,'poor','Mauvaise conduite',80,100,5)
  on conflict do nothing;
  insert into public.discipline_measures(etablissement_id, label, parent_notice_required) values
    (new.id,'Avertissement',true), (new.id,'Convocation',true), (new.id,'Travaux d’intérêt communautaire',true),
    (new.id,'Travaux de vacances',true), (new.id,'Conseil de discipline',true), (new.id,'Exclusion',true)
  on conflict do nothing;
  return new;
end $$;
create trigger discipline_seed_school after insert on public.etablissements
for each row execute function public.discipline_seed_defaults();

insert into public.discipline_settings(etablissement_id)
  select e.id from public.etablissements e on conflict do nothing;
insert into public.discipline_bands(etablissement_id,code,label,points_min,points_max,position)
select e.id,v.code,v.label,v.lo,v.hi,v.pos from public.etablissements e cross join (values
  ('excellent','Excellente conduite',0,0,1),('very_good','Très bonne conduite',10,30,2),
  ('good','Bonne conduite',35,50,3),('mediocre','Conduite médiocre',55,75,4),('poor','Mauvaise conduite',80,100,5)
) as v(code,label,lo,hi,pos) on conflict do nothing;
insert into public.discipline_measures(etablissement_id,label,parent_notice_required)
select e.id,v.label,true from public.etablissements e cross join (values
  ('Avertissement'),('Convocation'),('Travaux d’intérêt communautaire'),('Travaux de vacances'),('Conseil de discipline'),('Exclusion')
) as v(label) on conflict do nothing;

create view public.discipline_conduct_summary with (security_invoker = true) as
with school_years as (
  select distinct etablissement_id, annee_scolaire from public.periodes_scolaires
), totals as (
  select s.etablissement_id, s.id as student_id, y.annee_scolaire, c.points_capital, c.alert_threshold,
    coalesce(sum(d.points_deducted),0)::integer as points_deducted
  from public.students s
  join school_years y on y.etablissement_id = s.etablissement_id
  join public.discipline_settings c on c.etablissement_id = s.etablissement_id
  left join public.periodes_scolaires p on p.etablissement_id = s.etablissement_id and p.annee_scolaire = y.annee_scolaire
  left join public.discipline_decisions d on d.etablissement_id = s.etablissement_id and d.student_id = s.id and d.periode_id = p.id
  where not s.archive
  group by s.etablissement_id,s.id,y.annee_scolaire,c.points_capital,c.alert_threshold
)
select t.etablissement_id,t.student_id,t.annee_scolaire,t.points_capital,t.points_deducted,
  greatest(t.points_capital-t.points_deducted,0) as points_remaining,b.label as mention,
  (t.points_deducted >= t.alert_threshold) as needs_attention
from totals t left join public.discipline_bands b
  on b.etablissement_id=t.etablissement_id and b.actif
  and t.points_deducted between b.points_min and b.points_max;

alter table public.discipline_settings enable row level security;
alter table public.discipline_bands enable row level security;
alter table public.discipline_measures enable row level security;
alter table public.discipline_decisions enable row level security;

revoke all on public.discipline_settings,public.discipline_bands,public.discipline_measures,public.discipline_decisions from anon,authenticated;
grant select on public.discipline_settings,public.discipline_bands,public.discipline_measures,public.discipline_decisions to authenticated;
grant update on public.discipline_settings to authenticated;
grant insert,update on public.discipline_bands,public.discipline_measures to authenticated;
grant insert on public.discipline_decisions to authenticated;
grant select on public.discipline_conduct_summary to authenticated;
grant execute on function public.discipline_publish_decision(uuid) to authenticated;

create policy discipline_settings_read on public.discipline_settings for select to authenticated
using (etablissement_id=public.current_etablissement_id() and (
  public.has_role(auth.uid(),'dir'::public.app_role) or public.has_role(auth.uid(),'direction'::public.app_role)
  or public.has_role(auth.uid(),'disc'::public.app_role) or public.has_role(auth.uid(),'parent'::public.app_role)));
create policy discipline_settings_write on public.discipline_settings for update to authenticated
using (etablissement_id=public.current_etablissement_id() and public.has_role(auth.uid(),'dir'::public.app_role))
with check (etablissement_id=public.current_etablissement_id() and public.has_role(auth.uid(),'dir'::public.app_role));
create policy discipline_bands_read on public.discipline_bands for select to authenticated
using (etablissement_id=public.current_etablissement_id() and (
  public.has_role(auth.uid(),'dir'::public.app_role) or public.has_role(auth.uid(),'direction'::public.app_role)
  or public.has_role(auth.uid(),'disc'::public.app_role) or public.has_role(auth.uid(),'parent'::public.app_role)));
create policy discipline_bands_manage on public.discipline_bands for all to authenticated
using (etablissement_id=public.current_etablissement_id() and public.has_role(auth.uid(),'dir'::public.app_role))
with check (etablissement_id=public.current_etablissement_id() and public.has_role(auth.uid(),'dir'::public.app_role));
create policy discipline_measures_read on public.discipline_measures for select to authenticated
using (etablissement_id=public.current_etablissement_id() and (
  public.has_role(auth.uid(),'dir'::public.app_role) or public.has_role(auth.uid(),'direction'::public.app_role)
  or public.has_role(auth.uid(),'disc'::public.app_role) or public.has_role(auth.uid(),'parent'::public.app_role)));
create policy discipline_measures_manage on public.discipline_measures for all to authenticated
using (etablissement_id=public.current_etablissement_id() and public.has_role(auth.uid(),'dir'::public.app_role))
with check (etablissement_id=public.current_etablissement_id() and public.has_role(auth.uid(),'dir'::public.app_role));
create policy discipline_decisions_read on public.discipline_decisions for select to authenticated
using (
  (etablissement_id=public.current_etablissement_id() and (
    public.has_role(auth.uid(),'dir'::public.app_role) or public.has_role(auth.uid(),'direction'::public.app_role)
    or public.has_role(auth.uid(),'disc'::public.app_role)))
  or (parent_visible and public.has_role(auth.uid(),'parent'::public.app_role) and public.peut_voir_eleve(student_id))
);
create policy discipline_decisions_insert on public.discipline_decisions for insert to authenticated
with check (etablissement_id=public.current_etablissement_id() and public.has_role(auth.uid(),'disc'::public.app_role)
  and created_by=auth.uid() and validated_by=auth.uid());

revoke execute on function public.discipline_validate_band() from public,anon,authenticated;
revoke execute on function public.discipline_validate_capital() from public,anon,authenticated;
revoke execute on function public.discipline_guard_decision() from public,anon,authenticated;
revoke execute on function public.discipline_seed_defaults() from public,anon,authenticated;
revoke execute on function public.discipline_publish_decision(uuid) from public,anon;

commit;

