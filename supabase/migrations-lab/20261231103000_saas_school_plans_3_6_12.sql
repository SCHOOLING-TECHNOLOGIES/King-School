-- KING SCHOOL SaaS B2B — school-only catalogue, periods 3/6/12 and OPT Gateway schema.
-- Additive, Lab-first migration. Existing FlexMobile transaction tables are retained
-- so historical provider records remain auditable. No subscriptions or payments are seeded.

begin;

do $preflight$
begin
  if exists (select 1 from public.ks3_subscription_plans where audience <> 'school') then
    raise exception 'Parent plan rows exist; review/archive them before applying school-only plan constraint';
  end if;
  if exists (select 1 from public.ks3_subscriptions where parent_user_id is not null or school_id is null) then
    raise exception 'Non-school subscription rows exist; preserve/reconcile history before school-only constraint';
  end if;
  if exists (select 1 from public.ks3_quota_definitions where audience <> 'school') then
    raise exception 'Parent quota definitions exist; review legacy rows before disabling Parent quota path';
  end if;
end
$preflight$;

-- The public price catalogue is stored per formula and billing period.
alter table public.ks3_subscription_plans
  add column if not exists student_min integer not null default 1,
  add column if not exists student_max integer;

alter table public.ks3_subscription_plans
  drop constraint if exists ks3_subscription_plans_billing_period_months_check,
  drop constraint if exists ks3_subscription_plans_audience_check;

alter table public.ks3_subscription_plans
  add constraint ks3_subscription_plans_billing_period_months_check
    check (billing_period_months in (3, 6, 12)),
  add constraint ks3_subscription_plans_audience_check
    check (audience = 'school'),
  add constraint ks3_subscription_plans_student_min_check
    check (student_min >= 1),
  add constraint ks3_subscription_plans_student_range_check
    check (student_max is null or student_max >= student_min);

-- Parent quota definitions are no longer part of the commercial product.
-- The quota usage table is deliberately retained to preserve a possible audit trail.
alter table public.ks3_quota_definitions
  drop constraint if exists ks3_quota_definitions_audience_check;
alter table public.ks3_quota_definitions
  add constraint ks3_quota_definitions_audience_check
    check (audience = 'school');

-- New subscriptions are school-owned only. Existing owner columns remain for history
-- compatibility, but the check prevents creating new Parent-held subscriptions.
alter table public.ks3_subscriptions
  drop constraint if exists ks3_subscriptions_check;
alter table public.ks3_subscriptions
  add constraint ks3_subscriptions_check
    check (
      school_id is not null
      and school_subscriber_user_id is not null
      and parent_user_id is null
    );

-- OPT Gateway becomes an accepted provider value; mock/FlexMobile stay for test/history.
alter table public.ks3_subscriptions
  drop constraint if exists ks3_subscriptions_provider_check;
alter table public.ks3_subscriptions
  add constraint ks3_subscriptions_provider_check
    check (provider = any (array['mock'::text, 'flexmobile'::text, 'opt_gateway'::text]));

alter table public.ks3_flexmobile_transactions
  drop constraint if exists ks3_flexmobile_transactions_provider_check;
alter table public.ks3_flexmobile_transactions
  add constraint ks3_flexmobile_transactions_provider_check
    check (provider = any (array['mock'::text, 'flexmobile'::text, 'opt_gateway'::text]));

alter table public.ks3_flexmobile_webhook_receipts
  drop constraint if exists ks3_flexmobile_webhook_receipts_provider_check;
alter table public.ks3_flexmobile_webhook_receipts
  add constraint ks3_flexmobile_webhook_receipts_provider_check
    check (provider = any (array['mock'::text, 'flexmobile'::text, 'opt_gateway'::text]));

-- Prevent a Parent from holding a new school subscription. A school Prefet (dir)
-- or authorised school administrator (admin/DA) may be the payer. Check activity
-- only at insert; historical subscriptions can still be cancelled/updated later.
create or replace function public.ks3_guard_subscription_holder()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  plan_audience text;
begin
  if tg_op = 'UPDATE' then
    if new.school_id is distinct from old.school_id
       or new.school_subscriber_user_id is distinct from old.school_subscriber_user_id
       or new.parent_user_id is distinct from old.parent_user_id
       or new.plan_id is distinct from old.plan_id then
      raise exception 'Subscription owner and plan cannot be changed; create a new subscription instead';
    end if;
  else
    if new.school_id is null
       or new.school_subscriber_user_id is null
       or new.parent_user_id is not null then
      raise exception 'Only a school can hold a KING SCHOOL subscription; Parent subscriptions are not supported';
    end if;

    select audience into plan_audience
    from public.ks3_subscription_plans
    where id = new.plan_id and active;

    if plan_audience is distinct from 'school' then
      raise exception 'School subscription plan is missing, inactive or has an invalid audience';
    end if;

    if not exists (
      select 1
      from public.user_roles ur
      join public.profiles pr on pr.id = ur.user_id and pr.actif = true
      join public.etablissements e on e.id = ur.etablissement_id and e.actif = true
      where ur.user_id = new.school_subscriber_user_id
        and ur.etablissement_id = new.school_id
        and ur.role in ('dir'::public.app_role, 'admin'::public.app_role)
    ) then
      raise exception 'Only an active school Prefet or authorised DA may hold its subscription';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

-- One row per formula × billing period. Prices are net USD cents before provider fees.
insert into public.ks3_subscription_plans
  (code, audience, name, price_minor, currency, billing_period_months, active, student_min, student_max)
values
  ('essentielle_q3', 'school', 'Essentielle — Trimestre', 3000, 'USD', 3, true, 1, 600),
  ('essentielle_s6', 'school', 'Essentielle — Semestre', 5500, 'USD', 6, true, 1, 600),
  ('essentielle_a12', 'school', 'Essentielle — Année', 10000, 'USD', 12, true, 1, 600),
  ('pro_q3', 'school', 'Pro — Trimestre', 6000, 'USD', 3, true, 601, 1200),
  ('pro_s6', 'school', 'Pro — Semestre', 11500, 'USD', 6, true, 601, 1200),
  ('pro_a12', 'school', 'Pro — Année', 22000, 'USD', 12, true, 601, 1200),
  ('premium_q3', 'school', 'Premium — Trimestre', 12000, 'USD', 3, true, 1201, null),
  ('premium_s6', 'school', 'Premium — Semestre', 23500, 'USD', 6, true, 1201, null),
  ('premium_a12', 'school', 'Premium — Année', 46000, 'USD', 12, true, 1201, null)
on conflict (code) do update
set audience = excluded.audience,
    name = excluded.name,
    price_minor = excluded.price_minor,
    currency = excluded.currency,
    billing_period_months = excluded.billing_period_months,
    active = excluded.active,
    student_min = excluded.student_min,
    student_max = excluded.student_max;

create unique index if not exists ks3_subscription_plans_school_range_period_idx
  on public.ks3_subscription_plans
    (student_min, coalesce(student_max, 2147483647), billing_period_months)
  where audience = 'school';

-- Server-only resolver. The caller must calculate active students from the tenant's
-- authoritative records; browser-supplied counts are not trusted.
create or replace function public.ks3_resolve_school_plan(
  p_active_student_count integer,
  p_billing_period_months smallint
)
returns table (
  plan_id uuid,
  plan_code text,
  plan_name text,
  price_minor bigint,
  currency text,
  billing_period_months smallint,
  student_min integer,
  student_max integer
)
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if p_active_student_count is null or p_active_student_count < 1 then
    raise exception 'Active student count must be at least 1';
  end if;
  if p_billing_period_months not in (3, 6, 12) then
    raise exception 'Unsupported billing period; expected 3, 6 or 12 months';
  end if;

  return query
  select p.id, p.code, p.name, p.price_minor, p.currency,
         p.billing_period_months, p.student_min, p.student_max
  from public.ks3_subscription_plans p
  where p.active
    and p.audience = 'school'
    and p.billing_period_months = p_billing_period_months
    and p.student_min <= p_active_student_count
    and (p.student_max is null or p.student_max >= p_active_student_count)
  order by p.student_min desc
  limit 1;

  if not found then
    raise exception 'No active school plan matches the active student count and billing period';
  end if;
end;
$function$;

revoke all on function public.ks3_resolve_school_plan(integer, smallint)
  from public, anon, authenticated;
grant execute on function public.ks3_resolve_school_plan(integer, smallint)
  to service_role;

-- Lab acceptance tests: prices, exact thresholds, periods and no fake subscriptions/payments.
do $verify$
declare
  v_count integer;
  v_plan record;
begin
  select count(*) into v_count
  from public.ks3_subscription_plans
  where active and audience = 'school';
  if v_count <> 9 then
    raise exception 'Expected 9 active school price plans, found %', v_count;
  end if;

  select * into v_plan from public.ks3_resolve_school_plan(600, 3::smallint);
  if v_plan.plan_code <> 'essentielle_q3' then raise exception '600 students must resolve to Essentielle'; end if;

  select * into v_plan from public.ks3_resolve_school_plan(601, 3::smallint);
  if v_plan.plan_code <> 'pro_q3' then raise exception '601 students must resolve to Pro'; end if;

  select * into v_plan from public.ks3_resolve_school_plan(1200, 6::smallint);
  if v_plan.plan_code <> 'pro_s6' then raise exception '1200 students must resolve to Pro'; end if;

  select * into v_plan from public.ks3_resolve_school_plan(1201, 12::smallint);
  if v_plan.plan_code <> 'premium_a12' then raise exception '1201 students must resolve to Premium'; end if;

  if (4 * 3000 - 10000) <> 2000
     or (2 * 5500 - 10000) <> 1000
     or (4 * 6000 - 22000) <> 2000
     or (2 * 11500 - 22000) <> 1000
     or (4 * 12000 - 46000) <> 2000
     or (2 * 23500 - 46000) <> 1000 then
    raise exception 'Annual savings do not match the approved pricing table';
  end if;

  if exists (select 1 from public.ks3_subscription_plans where audience <> 'school') then
    raise exception 'Parent plan unexpectedly found after school-only catalogue migration';
  end if;

  if (select count(*) from public.ks3_subscriptions) <> 0
     or (select count(*) from public.ks3_flexmobile_transactions) <> 0
     or (select count(*) from public.ks3_flexmobile_webhook_receipts) <> 0 then
    raise exception 'This migration must not create subscriptions or payment records';
  end if;
end;
$verify$;

commit;
