
create table if not exists public.ks3_subscription_plan_quotas (
  plan_id uuid not null references public.ks3_subscription_plans(id) on delete cascade,
  quota_id uuid not null references public.ks3_quota_definitions(id) on delete cascade,
  limit_count bigint check (limit_count is null or limit_count >= 0),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (plan_id, quota_id)
);
alter table public.ks3_subscription_plan_quotas enable row level security;
drop policy if exists ks3_plan_quotas_read_relevant on public.ks3_subscription_plan_quotas;
create policy ks3_plan_quotas_read_relevant on public.ks3_subscription_plan_quotas
for select to authenticated using (
  active and exists (
    select 1
    from public.ks3_subscription_plans p
    join public.ks3_quota_definitions q on q.id = ks3_subscription_plan_quotas.quota_id and q.active
    where p.id = ks3_subscription_plan_quotas.plan_id and p.active
      and (
        (p.audience = 'parent' and q.audience = 'parent' and exists (
          select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'parent'::public.app_role
        ))
        or
        (p.audience = 'school' and q.audience = 'school' and exists (
          select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'dir'::public.app_role
        ))
      )
  )
);
revoke all on public.ks3_subscription_plan_quotas from anon, authenticated;
grant select on public.ks3_subscription_plan_quotas to authenticated;
grant all on public.ks3_subscription_plan_quotas to service_role;

create or replace function public.ks3_consume_quota(
  p_audience text,
  p_owner_id uuid,
  p_school_id uuid,
  p_quota_code text,
  p_units integer default 1
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_quota public.ks3_quota_definitions%rowtype;
  v_plan_id uuid;
  v_plan_limit bigint;
  v_effective_limit bigint;
  v_period_start date;
  v_period_end date;
  v_used bigint;
  v_key text;
begin
  if p_units is null or p_units < 1 or p_units > 10000 then
    raise exception 'Quota units must be between 1 and 10000';
  end if;

  if p_audience not in ('school','parent') then
    raise exception 'Unsupported quota audience';
  end if;
  if (p_audience = 'school' and (p_school_id is null or p_owner_id is null))
     or (p_audience = 'parent' and (p_school_id is not null or p_owner_id is null)) then
    raise exception 'Invalid quota owner scope';
  end if;

  if p_audience = 'parent' then
    if not exists (
      select 1 from public.user_roles ur
      where ur.user_id = p_owner_id and ur.role = 'parent'::public.app_role
    ) then raise exception 'Quota owner is not a Parent account'; end if;
  else
    if not exists (
      select 1 from public.user_roles ur
      where ur.user_id = p_owner_id and ur.etablissement_id = p_school_id
        and ur.role = 'dir'::public.app_role
    ) then raise exception 'Quota owner is not the school Prefet'; end if;
  end if;

  select * into v_quota
  from public.ks3_quota_definitions q
  where q.audience = p_audience and q.code = p_quota_code and q.active;
  if not found then raise exception 'Quota code is missing or inactive'; end if;

  if v_quota.period = 'lifetime' then
    v_period_start := date '0001-01-01';
    v_period_end := date '9999-12-31';
  elsif v_quota.period = 'month' then
    v_period_start := date_trunc('month', timezone('UTC', now()))::date;
    v_period_end := (v_period_start + interval '1 month' - interval '1 day')::date;
  elsif v_quota.period = 'quarter' then
    v_period_start := date_trunc('quarter', timezone('UTC', now()))::date;
    v_period_end := (v_period_start + interval '3 months' - interval '1 day')::date;
  else
    v_period_start := make_date(
      extract(year from timezone('UTC', now()))::integer
        - case when extract(month from timezone('UTC', now())) < 9 then 1 else 0 end,
      9, 1
    );
    v_period_end := (v_period_start + interval '1 year' - interval '1 day')::date;
  end if;

  if p_audience = 'parent' then
    select s.plan_id into v_plan_id
    from public.ks3_subscriptions s
    where s.parent_user_id = p_owner_id
      and s.status = 'active'
      and s.current_period_start <= now()
      and s.current_period_end > now()
    order by s.created_at desc limit 1;
  else
    select s.plan_id into v_plan_id
    from public.ks3_subscriptions s
    where s.school_id = p_school_id
      and s.school_subscriber_user_id = p_owner_id
      and s.status = 'active'
      and s.current_period_start <= now()
      and s.current_period_end > now()
    order by s.created_at desc limit 1;
  end if;

  v_effective_limit := v_quota.free_limit;
  if v_plan_id is not null then
    select pq.limit_count into v_plan_limit
    from public.ks3_subscription_plan_quotas pq
    where pq.plan_id = v_plan_id and pq.quota_id = v_quota.id and pq.active;
    if found then v_effective_limit := v_plan_limit; end if;
  end if;

  v_key := concat_ws(':', p_audience, coalesce(p_school_id::text, p_owner_id::text), v_quota.id::text, v_period_start::text);
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));

  if p_audience = 'parent' then
    select u.used into v_used from public.ks3_quota_usage u
    where u.parent_user_id = p_owner_id and u.quota_id = v_quota.id
      and u.period_start = v_period_start and u.period_end = v_period_end
    for update;
  else
    select u.used into v_used from public.ks3_quota_usage u
    where u.school_id = p_school_id and u.quota_id = v_quota.id
      and u.period_start = v_period_start and u.period_end = v_period_end
    for update;
  end if;
  v_used := coalesce(v_used, 0);

  if v_effective_limit is not null and v_used + p_units > v_effective_limit then
    return jsonb_build_object('allowed', false, 'reason', 'quota_exceeded',
      'code', p_quota_code, 'used', v_used, 'limit', v_effective_limit,
      'period_start', v_period_start, 'period_end', v_period_end);
  end if;

  if p_audience = 'parent' then
    insert into public.ks3_quota_usage(parent_user_id, quota_id, period_start, period_end, used)
    values (p_owner_id, v_quota.id, v_period_start, v_period_end, v_used + p_units)
    on conflict (parent_user_id, quota_id, period_start, period_end) where parent_user_id is not null
    do update set used = excluded.used, updated_at = now();
  else
    insert into public.ks3_quota_usage(school_id, school_subscriber_user_id, quota_id, period_start, period_end, used)
    values (p_school_id, p_owner_id, v_quota.id, v_period_start, v_period_end, v_used + p_units)
    on conflict (school_id, quota_id, period_start, period_end) where school_id is not null
    do update set used = excluded.used, updated_at = now();
  end if;

  return jsonb_build_object('allowed', true, 'code', p_quota_code,
    'used', v_used + p_units, 'limit', v_effective_limit,
    'period_start', v_period_start, 'period_end', v_period_end);
end;
$$;
revoke all on function public.ks3_consume_quota(text, uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.ks3_consume_quota(text, uuid, uuid, text, integer) to service_role;
