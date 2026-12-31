-- PROPOSITION ONLY — not applied to the live database.
-- Corrects the helper references after 20261214145851 moved those helpers to private.
-- SECURITY DEFINER remains intentionally restricted; search_path stays pinned to pg_catalog.

create or replace function public.discipline_guard_decision()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_year text;
  v_capital integer;
  v_used integer;
  v_notice boolean;
begin
  if tg_op = 'DELETE' then
    raise exception 'Les décisions disciplinaires sont immuables';
  end if;

  if tg_op = 'UPDATE' then
    if old.parent_visible or not new.parent_visible
      or new.id is distinct from old.id
      or new.etablissement_id is distinct from old.etablissement_id
      or new.student_id is distinct from old.student_id
      or new.periode_id is distinct from old.periode_id
      or new.incident_id is distinct from old.incident_id
      or new.mesure_id is distinct from old.mesure_id
      or new.points_deducted is distinct from old.points_deducted
      or new.motif is distinct from old.motif
      or new.created_by is distinct from old.created_by
      or new.validated_by is distinct from old.validated_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Seule la publication d’une décision interne est autorisée';
    end if;
    new.published_by := auth.uid();
    new.published_at := now();
    return new;
  end if;

  if auth.uid() is null
    or not private.has_role(auth.uid(), 'disc'::public.app_role)
    or new.etablissement_id is distinct from private.current_etablissement_id()
    or new.created_by is distinct from auth.uid()
    or new.validated_by is distinct from auth.uid() then
    raise exception 'Seul le Directeur de discipline de cet établissement peut valider une décision';
  end if;

  select p.annee_scolaire
    into v_year
    from public.periodes_scolaires p
   where p.id = new.periode_id
     and p.etablissement_id = new.etablissement_id;
  if v_year is null then
    raise exception 'Période absente ou rattachée à un autre établissement';
  end if;

  if new.incident_id is not null and not exists (
    select 1
      from public.incidents i
     where i.id = new.incident_id
       and i.etablissement_id = new.etablissement_id
       and i.student_id = new.student_id
       and i.statut = 'valide'
  ) then
    raise exception 'Le signalement doit être validé et correspondre à cet élève';
  end if;

  select parent_notice_required
    into v_notice
    from public.discipline_measures m
   where m.id = new.mesure_id
     and m.etablissement_id = new.etablissement_id
     and m.actif;
  if v_notice is null then
    raise exception 'Mesure inactive ou établissement incohérent';
  end if;

  perform 1
    from public.students s
   where s.id = new.student_id
     and s.etablissement_id = new.etablissement_id
   for update;

  select points_capital
    into v_capital
    from public.discipline_settings
   where etablissement_id = new.etablissement_id;

  select coalesce(sum(d.points_deducted), 0)::integer
    into v_used
    from public.discipline_decisions d
    join public.periodes_scolaires p
      on p.id = d.periode_id
     and p.etablissement_id = d.etablissement_id
   where d.etablissement_id = new.etablissement_id
     and d.student_id = new.student_id
     and p.annee_scolaire = v_year;

  if v_capital is null or new.points_deducted > v_capital - v_used then
    raise exception 'La déduction dépasse le capital annuel restant';
  end if;

  if v_notice or new.parent_visible then
    new.parent_visible := true;
    new.published_by := auth.uid();
    new.published_at := now();
  else
    new.parent_visible := false;
    new.published_by := null;
    new.published_at := null;
  end if;
  return new;
end
$function$;

-- The existing live ACL already shows EXECUTE only for postgres.
-- Preserve/reassert that boundary after replacing the function body.
revoke execute on function public.discipline_guard_decision()
  from public, anon, authenticated;
