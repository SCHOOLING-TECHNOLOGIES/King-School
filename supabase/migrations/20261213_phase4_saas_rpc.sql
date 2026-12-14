create or replace function public.ks3_consume_quota(
  p_audience text,
  p_quota_code text,
  p_increment bigint default 1,
  p_school_id uuid default null,
  p_period_start date default (current_date),
  p_period_end date default null
)
returns table (
  allowed boolean,
  limit_value bigint,
  used_value bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_definition public.ks3_quota_definitions%rowtype;
  v_user_id uuid := auth.uid();
  v_limit bigint;
  v_used bigint := 0;
  v_end date := coalesce(p_period_end, p_period_start);
  v_is_owner boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_increment is null or p_increment <= 0 then
    raise exception 'Quota increment must be positive';
  end if;
  if v_end < p_period_start then
    raise exception 'Quota period is invalid';
  end if;

  select d.* into v_definition
  from public.ks3_quota_definitions d
  where d.audience = p_audience
    and d.code = p_quota_code
    and d.active
  for share;

  if not found then
    raise exception 'Quota definition is missing or inactive';
  end if;

  v_limit := v_definition.free_limit;

  if p_audience = 'school' then
    if p_school_id is null or not exists (
      select 1
      from public.user_roles ur
      where ur.user_id = v_user_id
        and ur.etablissement_id = p_school_id
        and ur.role = 'dir'::public.app_role
    ) then
      raise exception 'Only the school Prefet may consume a school quota';
    end if;

    insert into public.ks3_quota_usage (
      school_id, school_subscriber_user_id, quota_id, period_start, period_end, used
    )
    values (p_school_id, v_user_id, v_definition.id, p_period_start, v_end, 0)
    on conflict (school_id, quota_id, period_start, period_end)
    where school_id is not null
    do nothing;

    select u.used into v_used
    from public.ks3_quota_usage u
    where u.school_id = p_school_id
      and u.quota_id = v_definition.id
      and u.period_start = p_period_start
      and u.period_end = v_end
    for update;

  elsif p_audience = 'parent' then
    if not exists (
      select 1
      from public.user_roles ur
      where ur.user_id = v_user_id
        and ur.role = 'parent'::public.app_role
    ) then
      raise exception 'Only a Parent account may consume a parent quota';
    end if;

    insert into public.ks3_quota_usage (
      parent_user_id, quota_id, period_start, period_end, used
    )
    values (v_user_id, v_definition.id, p_period_start, v_end, 0)
    on conflict (parent_user_id, quota_id, period_start, period_end)
    where parent_user_id is not null
    do nothing;

    select u.used into v_used
    from public.ks3_quota_usage u
    where u.parent_user_id = v_user_id
      and u.quota_id = v_definition.id
      and u.period_start = p_period_start
      and u.period_end = v_end
    for update;
  else
    raise exception 'Unknown quota audience';
  end if;

  if v_limit is not null and v_used + p_increment > v_limit then
    return query select false, v_limit, v_used;
    return;
  end if;

  v_used := v_used + p_increment;

  if p_audience = 'school' then
    update public.ks3_quota_usage u
    set used = v_used, updated_at = now()
    where u.school_id = p_school_id
      and u.quota_id = v_definition.id
      and u.period_start = p_period_start
      and u.period_end = v_end;
  else
    update public.ks3_quota_usage u
    set used = v_used, updated_at = now()
    where u.parent_user_id = v_user_id
      and u.quota_id = v_definition.id
      and u.period_start = p_period_start
      and u.period_end = v_end;
  end if;

  return query select true, v_limit, v_used;
end;
$$;

revoke all on function public.ks3_consume_quota(text, text, bigint, uuid, date, date) from public, anon, authenticated;
grant execute on function public.ks3_consume_quota(text, text, bigint, uuid, date, date) to authenticated;
