insert into public.ks3_quota_definitions (code, audience, free_limit, period, active) values
  ('active_classes',    'school', 1,  'lifetime', true),
  ('students',          'school', 30, 'lifetime', true),
  ('receipts_issued',   'school', 5,  'month',    true),
  ('assistant_access',  'school', 0,  'lifetime', true),
  ('official_bulletins','school', 0,  'lifetime', true),
  ('full_exports',      'school', 0,  'lifetime', true)
on conflict (audience, code) do nothing;

create or replace function public.ks3_release_quota(p_school_id uuid, p_owner_id uuid, p_quota_code text, p_units integer default 1)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_quota public.ks3_quota_definitions%rowtype;
  v_start date; v_end date; v_used bigint; v_key text;
begin
  if p_units is null or p_units < 1 or p_units > 10000 then raise exception 'Quota units must be between 1 and 10000'; end if;
  if p_school_id is null or p_owner_id is null then raise exception 'Invalid quota owner scope'; end if;
  if not exists (select 1 from public.user_roles ur where ur.user_id = p_owner_id and ur.etablissement_id = p_school_id and ur.role = 'dir'::public.app_role) then
    raise exception 'Quota owner is not the school Prefet';
  end if;
  select * into v_quota from public.ks3_quota_definitions q where q.audience = 'school' and q.code = p_quota_code and q.active;
  if not found then raise exception 'Quota code is missing or inactive'; end if;
  if v_quota.period <> 'lifetime' then raise exception 'Only lifetime (stock) quotas can be released'; end if;
  v_start := date '0001-01-01'; v_end := date '9999-12-31';
  v_key := concat_ws(':', 'school', p_school_id::text, v_quota.id::text, v_start::text);
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  select u.used into v_used from public.ks3_quota_usage u
   where u.school_id = p_school_id and u.quota_id = v_quota.id and u.period_start = v_start and u.period_end = v_end for update;
  if v_used is null then return jsonb_build_object('released', 0, 'used', 0, 'code', p_quota_code); end if;
  update public.ks3_quota_usage set used = greatest(v_used - p_units, 0), updated_at = now()
   where school_id = p_school_id and quota_id = v_quota.id and period_start = v_start and period_end = v_end;
  return jsonb_build_object('released', least(p_units, v_used), 'used', greatest(v_used - p_units, 0), 'code', p_quota_code);
end; $$;
revoke all on function public.ks3_release_quota(uuid,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.ks3_release_quota(uuid,uuid,text,integer) to service_role;