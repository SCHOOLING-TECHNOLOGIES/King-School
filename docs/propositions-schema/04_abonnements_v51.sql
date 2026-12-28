-- PROPOSITION : non appliquée à Supabase. Offres V5.1 des écoles (BUSINESS_RULES.md), plafonds et
-- traitement complet d'une notification de paiement déjà authentifiée. Aucune offre Parent.
alter table public.ks3_subscription_plans drop constraint ks3_subscription_plans_billing_period_months_check;
alter table public.ks3_subscription_plans add constraint ks3_subscription_plans_billing_period_months_check
  check (billing_period_months in (1, 3, 12));

insert into public.ks3_subscription_plans(code, audience, name, price_minor, currency, billing_period_months, active) values
  ('essentiel_mensuel','school','Essentiel',   2500,'USD', 1,true),
  ('essentiel_annuel', 'school','Essentiel',  25000,'USD',12,true),
  ('pro_mensuel',      'school','Pro',         5000,'USD', 1,true),
  ('pro_annuel',       'school','Pro',        50000,'USD',12,true),
  ('premium_mensuel',  'school','Premium',    10000,'USD', 1,true),
  ('premium_annuel',   'school','Premium',   100000,'USD',12,true)
on conflict (code) do update set name = excluded.name, price_minor = excluded.price_minor,
  billing_period_months = excluded.billing_period_months, active = excluded.active;

-- Mêmes codes que la migration phase4_free_tier_quotas, déjà en ligne : ses limites sont conservées.
insert into public.ks3_quota_definitions(code, audience, free_limit, period) values
  ('active_classes','school', 1,'lifetime'),
  ('students',  'school',30,'lifetime'),
  ('receipts_issued',     'school', 5,'month')
on conflict (audience, code) do nothing;

insert into public.ks3_subscription_plan_quotas(plan_id, quota_id, limit_count)
select p.id, q.id, case when q.code <> 'students' then null
    when p.code like 'essentiel%' then 400 when p.code like 'pro%' then 1200 else 3500 end
from public.ks3_subscription_plans p cross join public.ks3_quota_definitions q
where p.code ~ '^(essentiel|pro|premium)_(mensuel|annuel)$' and q.audience = 'school'
  and q.code in ('active_classes','students','receipts_issued')
on conflict (plan_id, quota_id) do update set limit_count = excluded.limit_count, active = true;

-- Appelée par le webhook après vérification de la signature. Idempotente par événement et par
-- transaction : une notification répétée ne prolonge jamais deux fois un abonnement. Une transaction
-- de simulation (provider = 'mock') n'est jamais reconnue.
create or replace function public.ks3_traiter_evenement_paiement(
  _evenement_id text, _empreinte text, _reference text, _statut text, _montant bigint, _devise text
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  t public.ks3_flexmobile_transactions%rowtype;
  s public.ks3_subscriptions%rowtype;
  v_mois integer; v_debut timestamptz; v_refus text; v_traite timestamptz; v_ancienne text;
begin
  insert into public.ks3_flexmobile_webhook_receipts(provider, provider_event_id, payload_hash)
    values ('flexmobile', _evenement_id, _empreinte) on conflict (provider, provider_event_id) do nothing;
  select payload_hash, processed_at into v_ancienne, v_traite from public.ks3_flexmobile_webhook_receipts
    where provider = 'flexmobile' and provider_event_id = _evenement_id for update;
  if v_ancienne <> _empreinte then return jsonb_build_object('resultat','refuse','motif','contenu_different'); end if;
  if v_traite is not null then return jsonb_build_object('resultat','deja_traite'); end if;

  select * into t from public.ks3_flexmobile_transactions
    where idempotency_key = _reference and provider = 'flexmobile' for update;
  if not found then v_refus := 'transaction_inconnue';
  elsif _statut not in ('succeeded','failed','refunded') then v_refus := 'statut_inconnu';
  elsif t.amount_minor <> _montant or t.currency <> _devise then v_refus := 'montant_different';
  elsif (t.status, _statut) not in (('pending','succeeded'),('pending','failed'),('failed','succeeded'),('succeeded','refunded')) then
    v_refus := 'transition_impossible';
  end if;
  if v_refus is not null then
    update public.ks3_flexmobile_webhook_receipts set result = 'rejected', processed_at = now()
      where provider = 'flexmobile' and provider_event_id = _evenement_id;
    return jsonb_build_object('resultat','refuse','motif',v_refus);
  end if;

  update public.ks3_flexmobile_transactions set status = _statut, signature_verified = true,
    provider_event_id = _evenement_id, processed_at = now() where id = t.id;
  select * into s from public.ks3_subscriptions where id = t.subscription_id for update;
  if _statut = 'succeeded' then
    select billing_period_months into v_mois from public.ks3_subscription_plans where id = s.plan_id;
    v_debut := case when s.status = 'active' and s.provider = 'flexmobile' and s.current_period_end > now()
      then s.current_period_end else now() end;
    update public.ks3_subscriptions set status = 'active', provider = 'flexmobile',
      current_period_start = case when v_debut > now() then current_period_start else now() end,
      current_period_end = v_debut + make_interval(months => v_mois) where id = s.id;
  elsif _statut = 'refunded' then
    update public.ks3_subscriptions set status = 'cancelled' where id = s.id;
  elsif s.status = 'trial' then
    update public.ks3_subscriptions set status = 'expired' where id = s.id;
  end if;
  insert into public.journal(etablissement_id, auteur_nom, action, cible, avant, apres)
    values (s.school_id, 'Service de paiement', 'Paiement d''abonnement traité', _reference,
      jsonb_build_object('statut', t.status), jsonb_build_object('statut', _statut, 'montant', _montant, 'devise', _devise));
  update public.ks3_flexmobile_webhook_receipts set result = 'processed', processed_at = now()
    where provider = 'flexmobile' and provider_event_id = _evenement_id;
  return jsonb_build_object('resultat','traite','statut',_statut);
end $$;
revoke all on function public.ks3_traiter_evenement_paiement(text,text,text,text,bigint,text) from public, anon, authenticated;
grant execute on function public.ks3_traiter_evenement_paiement(text,text,text,text,bigint,text) to service_role;
notify pgrst, 'reload schema';
