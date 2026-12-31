
create table if not exists public.ks3_subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]{2,50}$'),
  audience text not null check (audience in ('school','parent')),
  name text not null check (char_length(btrim(name)) between 2 and 100),
  price_minor bigint not null default 0 check (price_minor >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  billing_period_months smallint not null default 3 check (billing_period_months = 3),
  active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.ks3_subscriptions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.etablissements(id) on delete restrict,
  school_subscriber_user_id uuid references auth.users(id) on delete restrict,
  parent_user_id uuid references auth.users(id) on delete restrict,
  plan_id uuid not null references public.ks3_subscription_plans(id) on delete restrict,
  status text not null default 'trial'
    check (status in ('trial','active','past_due','cancelled','expired')),
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  provider text not null default 'mock' check (provider in ('mock','flexmobile')),
  provider_customer_ref text,
  provider_subscription_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((school_id is not null and school_subscriber_user_id is not null and parent_user_id is null)
      or (school_id is null and school_subscriber_user_id is null and parent_user_id is not null)),
  check (current_period_end > current_period_start),
  unique (provider, provider_subscription_ref)
);
create index if not exists ks3_subscriptions_school_idx on public.ks3_subscriptions(school_id, status);
create index if not exists ks3_subscriptions_parent_idx on public.ks3_subscriptions(parent_user_id, status);
create unique index if not exists ks3_one_current_school_sub
  on public.ks3_subscriptions(school_id) where status in ('trial','active','past_due');
create unique index if not exists ks3_one_current_parent_sub
  on public.ks3_subscriptions(parent_user_id) where status in ('trial','active','past_due');

create table if not exists public.ks3_quota_definitions (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[a-z0-9_]{2,50}$'),
  audience text not null check (audience in ('school','parent')),
  free_limit bigint check (free_limit is null or free_limit >= 0),
  period text not null default 'school_year' check (period in ('lifetime','month','quarter','school_year')),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (audience, code)
);

create table if not exists public.ks3_quota_usage (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.etablissements(id) on delete cascade,
  school_subscriber_user_id uuid references auth.users(id) on delete cascade,
  parent_user_id uuid references auth.users(id) on delete cascade,
  quota_id uuid not null references public.ks3_quota_definitions(id) on delete restrict,
  period_start date not null,
  period_end date not null,
  used bigint not null default 0 check (used >= 0),
  updated_at timestamptz not null default now(),
  check (period_end >= period_start),
  check ((school_id is not null and school_subscriber_user_id is not null and parent_user_id is null)
      or (school_id is null and school_subscriber_user_id is null and parent_user_id is not null))
);
create unique index if not exists ks3_quota_usage_school_uniq
  on public.ks3_quota_usage(school_id, quota_id, period_start, period_end) where school_id is not null;
create unique index if not exists ks3_quota_usage_parent_uniq
  on public.ks3_quota_usage(parent_user_id, quota_id, period_start, period_end) where parent_user_id is not null;

create table if not exists public.ks3_flexmobile_transactions (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.ks3_subscriptions(id) on delete restrict,
  provider text not null default 'mock' check (provider in ('mock','flexmobile')),
  provider_event_id text,
  idempotency_key text not null,
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status text not null check (status in ('pending','succeeded','failed','refunded')),
  signature_verified boolean not null default false,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, provider_event_id),
  unique (idempotency_key)
);
create index if not exists ks3_flexmobile_transactions_sub_idx
  on public.ks3_flexmobile_transactions(subscription_id, created_at desc);

create table if not exists public.ks3_flexmobile_webhook_receipts (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('mock','flexmobile')),
  provider_event_id text not null,
  payload_hash text not null check (payload_hash ~ '^[a-f0-9]{64}$'),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  result text not null default 'received' check (result in ('received','processed','rejected')),
  unique (provider, provider_event_id)
);

create or replace function public.ks3_guard_subscription_holder()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  plan_audience text;
begin
  select audience into plan_audience from public.ks3_subscription_plans where id = new.plan_id and active;
  if plan_audience is null then
    raise exception 'Subscription plan is missing or inactive';
  end if;

  if new.school_id is not null then
    if plan_audience <> 'school' or not exists (
      select 1 from public.user_roles ur
      where ur.user_id = new.school_subscriber_user_id
        and ur.etablissement_id = new.school_id
        and ur.role = 'dir'::public.app_role
    ) then
      raise exception 'Only the school Prefet may hold its subscription';
    end if;
  else
    if plan_audience <> 'parent' or not exists (
      select 1 from public.user_roles ur
      where ur.user_id = new.parent_user_id
        and ur.role = 'parent'::public.app_role
    ) then
      raise exception 'Subscription owner must be a Parent account';
    end if;
  end if;

  if tg_op = 'UPDATE' and (
       new.school_id is distinct from old.school_id
    or new.school_subscriber_user_id is distinct from old.school_subscriber_user_id
    or new.parent_user_id is distinct from old.parent_user_id
  ) then
    raise exception 'Subscription owner cannot be changed';
  end if;

  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.ks3_guard_subscription_holder() from public, anon, authenticated;
drop trigger if exists ks3_guard_subscription_holder on public.ks3_subscriptions;
create trigger ks3_guard_subscription_holder
before insert or update on public.ks3_subscriptions
for each row execute function public.ks3_guard_subscription_holder();

alter table public.ks3_subscription_plans enable row level security;
alter table public.ks3_subscriptions enable row level security;
alter table public.ks3_quota_definitions enable row level security;
alter table public.ks3_quota_usage enable row level security;
alter table public.ks3_flexmobile_transactions enable row level security;
alter table public.ks3_flexmobile_webhook_receipts enable row level security;

drop policy if exists ks3_plans_read_active on public.ks3_subscription_plans;
create policy ks3_plans_read_active on public.ks3_subscription_plans
for select to authenticated using (active);

drop policy if exists ks3_school_or_parent_reads_own_subscription on public.ks3_subscriptions;
create policy ks3_school_or_parent_reads_own_subscription on public.ks3_subscriptions
for select to authenticated using (
  (parent_user_id = auth.uid() and exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.role = 'parent'::public.app_role
  ))
  or
  (school_id is not null and school_subscriber_user_id = auth.uid() and exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid()
      and ur.etablissement_id = ks3_subscriptions.school_id
      and ur.role = 'dir'::public.app_role
  ))
);

drop policy if exists ks3_quota_definitions_read_relevant on public.ks3_quota_definitions;
create policy ks3_quota_definitions_read_relevant on public.ks3_quota_definitions
for select to authenticated using (
  (audience = 'parent' and exists (
    select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role = 'parent'::public.app_role
  ))
  or
  (audience = 'school' and exists (
    select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role = 'dir'::public.app_role
  ))
);

drop policy if exists ks3_quota_usage_read_own on public.ks3_quota_usage;
create policy ks3_quota_usage_read_own on public.ks3_quota_usage
for select to authenticated using (
  (parent_user_id = auth.uid() and exists (
    select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role = 'parent'::public.app_role
  ))
  or
  (school_id is not null and school_subscriber_user_id = auth.uid() and exists (
    select 1 from public.user_roles ur where ur.user_id = auth.uid()
      and ur.etablissement_id = ks3_quota_usage.school_id
      and ur.role = 'dir'::public.app_role
  ))
);

drop policy if exists ks3_transaction_read_subscription_owner on public.ks3_flexmobile_transactions;
create policy ks3_transaction_read_subscription_owner on public.ks3_flexmobile_transactions
for select to authenticated using (
  exists (
    select 1 from public.ks3_subscriptions s
    where s.id = ks3_flexmobile_transactions.subscription_id
      and (
        (s.parent_user_id = auth.uid() and exists (
          select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role = 'parent'::public.app_role
        ))
        or
        (s.school_id is not null and s.school_subscriber_user_id = auth.uid() and exists (
          select 1 from public.user_roles ur where ur.user_id = auth.uid()
            and ur.etablissement_id = s.school_id
            and ur.role = 'dir'::public.app_role
        ))
      )
  )
);

revoke all on public.ks3_subscription_plans, public.ks3_subscriptions,
  public.ks3_quota_definitions, public.ks3_quota_usage,
  public.ks3_flexmobile_transactions, public.ks3_flexmobile_webhook_receipts
from anon, authenticated;
grant select on public.ks3_subscription_plans, public.ks3_subscriptions,
  public.ks3_quota_definitions, public.ks3_quota_usage,
  public.ks3_flexmobile_transactions to authenticated;
grant all on public.ks3_subscription_plans, public.ks3_subscriptions,
  public.ks3_quota_definitions, public.ks3_quota_usage,
  public.ks3_flexmobile_transactions, public.ks3_flexmobile_webhook_receipts to service_role;
