begin;

alter table public.discipline_settings
  add column incident_alert_threshold integer not null default 3
  check (incident_alert_threshold between 1 and 50);

create or replace view public.discipline_conduct_summary with (security_invoker = true) as
with school_years as (
  select distinct etablissement_id, annee_scolaire from public.periodes_scolaires
), scope as (
  select s.etablissement_id,s.id as student_id,y.annee_scolaire,c.points_capital,c.alert_threshold,c.incident_alert_threshold
  from public.students s join school_years y on y.etablissement_id=s.etablissement_id
  join public.discipline_settings c on c.etablissement_id=s.etablissement_id
  where not s.archive
), decision_totals as (
  select d.etablissement_id,d.student_id,p.annee_scolaire,sum(d.points_deducted)::integer as points_deducted
  from public.discipline_decisions d join public.periodes_scolaires p
    on p.id=d.periode_id and p.etablissement_id=d.etablissement_id
  group by d.etablissement_id,d.student_id,p.annee_scolaire
), incident_totals as (
  select i.etablissement_id,i.student_id,p.annee_scolaire,count(distinct i.id)::integer as incident_count
  from public.incidents i join public.periodes_scolaires p
    on p.etablissement_id=i.etablissement_id and p.date_debut is not null and p.date_fin is not null
    and i.date_incident between p.date_debut and p.date_fin
  where i.statut='valide'
  group by i.etablissement_id,i.student_id,p.annee_scolaire
), totals as (
  select s.*,coalesce(d.points_deducted,0)::integer as points_deducted,
    coalesce(i.incident_count,0)::integer as incident_count
  from scope s left join decision_totals d using (etablissement_id,student_id,annee_scolaire)
  left join incident_totals i using (etablissement_id,student_id,annee_scolaire)
)
select t.etablissement_id,t.student_id,t.annee_scolaire,t.points_capital,t.points_deducted,
  greatest(t.points_capital-t.points_deducted,0) as points_remaining,b.label as mention,
  (t.points_deducted>=t.alert_threshold or t.incident_count>=t.incident_alert_threshold) as needs_attention,
  t.incident_count,t.incident_alert_threshold
from totals t left join public.discipline_bands b
  on b.etablissement_id=t.etablissement_id and b.actif
  and t.points_deducted between b.points_min and b.points_max;

commit;

