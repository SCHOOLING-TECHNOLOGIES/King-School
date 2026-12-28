-- PROPOSITION : non appliquée à Supabase. Agrégats anonymes de l'espace Ministère.
-- Aucun nom d'école, d'élève ou d'agent n'est renvoyé. Un groupe de moins de 5 élèves n'est pas
-- chiffré, et la répartition filles/garçons est masquée dès qu'un des deux groupes est sous 5.
create or replace function public.statistiques_ministere()
returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  with ecoles as (
    select id, coalesce(nullif(initcap(btrim(ville)), ''), 'Non renseignée') as ville
    from public.etablissements where actif
  ), eleves as (
    select s.id, s.sexe, e.ville, c.niveau
    from public.students s join ecoles e on e.id = s.etablissement_id
    left join public.classes c on c.id = s.classe_id
    where not s.archive
  ), marques as (
    select count(*) as saisies, count(*) filter (where p.statut in ('P','R')) as presents
    from public.presences p join ecoles e on e.id = p.etablissement_id
    join public.sessions_appel a on a.id = p.session_id
    where a.date_appel > current_date - 30
  ), groupes as (
    select 'total' as axe, '' as nom, count(*) as n,
      count(*) filter (where sexe = 'F') as f, count(*) filter (where sexe = 'M') as g from eleves
    union all
    select 'ville', ville, count(*), count(*) filter (where sexe = 'F'), count(*) filter (where sexe = 'M')
      from eleves group by ville
    union all
    select 'niveau', coalesce(niveau, 'Sans classe'), count(*), count(*) filter (where sexe = 'F'), count(*) filter (where sexe = 'M')
      from eleves group by niveau
  ), publics as (
    select axe, nom, jsonb_build_object('nom', nom,
      'eleves', case when n >= 5 then n end,
      'filles', case when f >= 5 and g >= 5 then f end,
      'garcons', case when f >= 5 and g >= 5 then g end) as ligne
    from groupes
  )
  select jsonb_build_object(
    'ecoles', (select count(*) from ecoles),
    'classes', (select count(*) from public.classes c join ecoles e on e.id = c.etablissement_id where not c.archivee),
    'enseignants', (select count(distinct r.user_id) from public.roles_attribues r join ecoles e on e.id = r.etablissement_id
      join public.profiles p on p.id = r.user_id where r.role = 'prof' and p.actif),
    'total', (select ligne from publics where axe = 'total'),
    'presence', (select case when saisies >= 5 then round(100.0 * presents / saisies, 1) end from marques),
    'parVille', coalesce((select jsonb_agg(ligne || jsonb_build_object('ecoles',
        (select count(*) from ecoles where ville = nom)) order by nom) from publics where axe = 'ville'), '[]'),
    'parNiveau', coalesce((select jsonb_agg(ligne order by nom) from publics where axe = 'niveau'), '[]')
  )
$$;
revoke all on function public.statistiques_ministere() from public, anon, authenticated;
grant execute on function public.statistiques_ministere() to service_role;
notify pgrst, 'reload schema';
