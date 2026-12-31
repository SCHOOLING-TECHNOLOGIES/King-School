-- PRODUCTION CANDIDATE — NOT an active migration.
-- Do not move to supabase/migrations until the prerequisite roles_attribues schema
-- and MINEDU-NC privacy policy are approved and deployed. Production currently lacks
-- public.roles_attribues, required to count teachers by assigned role.
-- Ministry statistics: aggregated, anonymised, service-role-only RPC.
-- Provisional suppression threshold is 5 from the schema proposal.
-- Per-city/per-level groups additionally require at least 5 active schools.
-- This migration is Lab-first; the policy must be approved by MINEDU before Production.

create or replace function public.statistiques_ministere()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $function$
with active_schools as (
  select
    e.id,
    coalesce(nullif(initcap(btrim(e.ville)), ''), 'Non renseignée') as ville
  from public.etablissements e
  where e.actif = true
),
student_rows as (
  select
    s.id,
    s.sexe,
    s.etablissement_id,
    e.ville,
    coalesce(c.niveau, 'Sans classe') as niveau
  from public.students s
  join active_schools e on e.id = s.etablissement_id
  left join public.classes c on c.id = s.classe_id
  where s.archive = false
),
overall as (
  select
    count(*)::bigint as eleves,
    count(*) filter (where sexe = 'F')::bigint as filles,
    count(*) filter (where sexe = 'M')::bigint as garcons
  from student_rows
),
by_city as (
  select
    ville as nom,
    count(*)::bigint as eleves,
    count(distinct etablissement_id)::bigint as ecoles,
    count(*) filter (where sexe = 'F')::bigint as filles,
    count(*) filter (where sexe = 'M')::bigint as garcons
  from student_rows
  group by ville
),
by_level as (
  select
    niveau as nom,
    count(*)::bigint as eleves,
    count(distinct etablissement_id)::bigint as ecoles,
    count(*) filter (where sexe = 'F')::bigint as filles,
    count(*) filter (where sexe = 'M')::bigint as garcons
  from student_rows
  group by niveau
),
attendance_rollup as (
  select
    count(*)::bigint as saisies,
    count(distinct p.etablissement_id)::bigint as ecoles,
    count(*) filter (where p.statut in ('P', 'R'))::bigint as presents
  from public.presences p
  join active_schools e on e.id = p.etablissement_id
  join public.sessions_appel a on a.id = p.session_id
  where a.date_appel >= current_date - 30
),
school_totals as (
  select count(*)::bigint as n from active_schools
),
class_totals as (
  select count(*)::bigint as n
  from public.classes c
  join active_schools e on e.id = c.etablissement_id
  where c.archivee = false
),
teacher_totals as (
  select count(distinct r.user_id)::bigint as n
  from public.roles_attribues r
  join active_schools e on e.id = r.etablissement_id
  join public.profiles p on p.id = r.user_id
  where r.role = 'prof'::public.app_role
    and p.actif = true
)
select jsonb_build_object(
  'ecoles',
    (select case when n >= 5 then n else null end from school_totals),
  'classes',
    (select case when n >= 5 then n else null end from class_totals),
  'enseignants',
    (select case when n >= 5 then n else null end from teacher_totals),
  'total',
    (select jsonb_build_object(
      'nom', 'Ensemble',
      'eleves', case when o.eleves >= 5 and st.n >= 5 then o.eleves else null end,
      'filles', case when o.filles >= 5 and o.garcons >= 5 and st.n >= 5 then o.filles else null end,
      'garcons', case when o.filles >= 5 and o.garcons >= 5 and st.n >= 5 then o.garcons else null end
    )
    from overall o cross join school_totals st),
  'presence',
    (select case
      when a.saisies >= 5 and a.ecoles >= 5
      then round(100.0 * a.presents / nullif(a.saisies, 0), 1)
      else null
    end
    from attendance_rollup a),
  'parVille',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'nom', c.nom,
          'eleves', c.eleves,
          'filles', case when c.filles >= 5 and c.garcons >= 5 then c.filles else null end,
          'garcons', case when c.filles >= 5 and c.garcons >= 5 then c.garcons else null end,
          'ecoles', c.ecoles
        )
        order by c.nom
      )
      from by_city c
      where c.eleves >= 5 and c.ecoles >= 5
    ), '[]'::jsonb),
  'parNiveau',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'nom', n.nom,
          'eleves', n.eleves,
          'filles', case when n.filles >= 5 and n.garcons >= 5 then n.filles else null end,
          'garcons', case when n.filles >= 5 and n.garcons >= 5 then n.garcons else null end
        )
        order by n.nom
      )
      from by_level n
      where n.eleves >= 5 and n.ecoles >= 5
    ), '[]'::jsonb)
);
$function$;

comment on function public.statistiques_ministere() is
  'Aggregated Ministry dashboard only. Provisional k-anonymity threshold 5; city/level groups require 5 active schools. Review with MINEDU before Production.';

revoke all on function public.statistiques_ministere() from public, anon, authenticated;
grant execute on function public.statistiques_ministere() to service_role;

do $verify$
begin
  if has_function_privilege('anon', 'public.statistiques_ministere()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.statistiques_ministere()', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.statistiques_ministere()', 'EXECUTE') then
    raise exception 'Ministry statistics RPC must be executable only by service_role';
  end if;
end
$verify$;

notify pgrst, 'reload schema';
