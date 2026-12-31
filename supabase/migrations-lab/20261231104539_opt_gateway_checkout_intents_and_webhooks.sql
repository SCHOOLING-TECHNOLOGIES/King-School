-- KING SCHOOL — OPT Gateway checkout intent ledger and verified webhook finalization.
-- Lab-first only. No checkout, subscription, or payment is created by this migration.
-- Only signed webhook processing may create an ACTIVE school subscription.

begin;

create table if not exists public.ks3_checkout_intents (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  school_id uuid not null references public.etablissements(id) on delete restrict,
  payer_user_id uuid not null references auth.users(id) on delete restrict,
  plan_id uuid not null references public.ks3_subscription_plans(id) on delete restrict,
  billing_period_months smallint not null check (billing_period_months in (3,6,12)),
  active_student_count integer not null check (active_student_count >= 1),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency = 'USD'),
  provider text not null default 'opt_gateway' check (provider = 'opt_gateway'),
  provider_reference text not null unique,
  provider_session_id text,
  checkout_url text,
  status text not null default 'created'
    check (status in ('created','checkout_created','succeeded','failed','expired','cancelled','review_required')),
  provider_event_id text,
  subscription_id uuid references public.ks3_subscriptions(id) on delete restrict,
  failure_code text,
  expires_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ks3_checkout_intents_request_unique unique (school_id,payer_user_id,request_id)
);

create unique index if not exists ks3_checkout_intents_provider_session_unique
  on public.ks3_checkout_intents(provider,provider_session_id)
  where provider_session_id is not null;

create index if not exists ks3_checkout_intents_school_status_idx
  on public.ks3_checkout_intents(school_id,status,created_at desc);

alter table public.ks3_checkout_intents enable row level security;
revoke all on table public.ks3_checkout_intents from anon, authenticated;
grant select, insert, update on table public.ks3_checkout_intents to service_role;

create or replace function public.ks3_create_checkout_intent(
  p_user_id uuid,
  p_school_id uuid,
  p_billing_period_months smallint,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $function$
declare
  v_students integer;
  v_plan record;
  v_intent public.ks3_checkout_intents%rowtype;
  v_reference text;
begin
  if p_user_id is null or p_school_id is null or p_request_id is null
     or p_billing_period_months not in (3,6,12) then
    raise exception 'Invalid school checkout request';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('ks3_checkout:'||p_school_id::text||':'||p_user_id::text||':'||p_request_id::text,0)
  );

  if not exists (
    select 1
    from public.profiles pr
    join public.user_roles ur on ur.user_id=pr.id
    join public.etablissements e on e.id=ur.etablissement_id
    where pr.id=p_user_id
      and pr.actif=true
      and e.id=p_school_id
      and e.actif=true
      and ur.role in ('dir'::public.app_role,'admin'::public.app_role)
  ) then
    raise exception 'Only an active school Prefet or DA may initiate this checkout';
  end if;

  select * into v_intent
  from public.ks3_checkout_intents
  where school_id=p_school_id
    and payer_user_id=p_user_id
    and request_id=p_request_id
  for update;

  if found then
    if v_intent.billing_period_months<>p_billing_period_months then
      raise exception 'Idempotency key already used for a different billing period';
    end if;
    if v_intent.status in ('failed','expired','cancelled','review_required') then
      raise exception 'This checkout attempt is no longer payable; create a new request id';
    end if;
    if v_intent.status='succeeded' then
      raise exception 'This checkout attempt has already been completed';
    end if;
    return jsonb_build_object(
      'intent_id',v_intent.id,'request_id',v_intent.request_id,
      'school_id',v_intent.school_id,'plan_id',v_intent.plan_id,
      'billing_period_months',v_intent.billing_period_months,
      'active_student_count',v_intent.active_student_count,
      'amount_minor',v_intent.amount_minor,'currency',v_intent.currency,
      'reference',v_intent.provider_reference,'status',v_intent.status,
      'checkout_session_id',v_intent.provider_session_id,
      'checkout_url',v_intent.checkout_url,'reused',true
    );
  end if;

  select count(*)::integer into v_students
  from public.students s
  where s.etablissement_id=p_school_id and s.archive=false;

  if v_students<1 then
    raise exception 'At least one active, non-archived student is required';
  end if;

  select * into v_plan
  from public.ks3_resolve_school_plan(v_students,p_billing_period_months);

  v_reference := 'KS-'||upper(replace(gen_random_uuid()::text,'-',''));

  insert into public.ks3_checkout_intents (
    request_id,school_id,payer_user_id,plan_id,billing_period_months,
    active_student_count,amount_minor,currency,provider,provider_reference
  )
  values (
    p_request_id,p_school_id,p_user_id,v_plan.plan_id,p_billing_period_months,
    v_students,v_plan.price_minor,v_plan.currency,'opt_gateway',v_reference
  )
  returning * into v_intent;

  return jsonb_build_object(
    'intent_id',v_intent.id,'request_id',v_intent.request_id,
    'school_id',v_intent.school_id,'plan_id',v_intent.plan_id,
    'plan_code',v_plan.plan_code,'plan_name',v_plan.plan_name,
    'billing_period_months',v_intent.billing_period_months,
    'active_student_count',v_intent.active_student_count,
    'amount_minor',v_intent.amount_minor,'currency',v_intent.currency,
    'reference',v_intent.provider_reference,'status',v_intent.status,
    'checkout_session_id',null,'checkout_url',null,'reused',false
  );
end;
$function$;

create or replace function public.ks3_attach_opt_checkout_session(
  p_intent_id uuid,
  p_provider_session_id text,
  p_checkout_url text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $function$
declare
  v_intent public.ks3_checkout_intents%rowtype;
begin
  if p_intent_id is null
     or p_provider_session_id is null
     or length(btrim(p_provider_session_id))<4
     or p_checkout_url is null then
    raise exception 'Invalid OPT Gateway checkout session';
  end if;

  if p_checkout_url !~ '^https://pay\.optgateway\.com/pay/[A-Za-z0-9_-]+' then
    raise exception 'Checkout URL is not an official OPT Gateway payment URL';
  end if;

  select * into v_intent from public.ks3_checkout_intents
  where id=p_intent_id for update;

  if not found then raise exception 'Checkout intent not found'; end if;

  if v_intent.status='checkout_created'
     and v_intent.provider_session_id=p_provider_session_id
     and v_intent.checkout_url=p_checkout_url then
    return jsonb_build_object('attached',true,'reused',true,'status',v_intent.status);
  end if;

  if v_intent.status<>'created' then
    raise exception 'Checkout intent is not in a state that accepts a session';
  end if;

  update public.ks3_checkout_intents
  set provider_session_id=p_provider_session_id,
      checkout_url=p_checkout_url,
      status='checkout_created',
      updated_at=now()
  where id=p_intent_id;

  return jsonb_build_object('attached',true,'reused',false,'status','checkout_created');
end;
$function$;

create or replace function public.ks3_process_opt_checkout_webhook(
  p_event_id text,
  p_payload_hash text,
  p_event_type text,
  p_reference text,
  p_amount_minor bigint,
  p_currency text,
  p_session_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $function$
declare
  v_intent public.ks3_checkout_intents%rowtype;
  v_receipt public.ks3_flexmobile_webhook_receipts%rowtype;
  v_subscription_id uuid;
  v_rows integer;
  v_target_status text;
begin
  if p_event_id is null or length(btrim(p_event_id))<3 or length(p_event_id)>200
     or p_payload_hash !~ '^[a-f0-9]{64}$'
     or p_reference is null or length(btrim(p_reference))<3
     or p_amount_minor is null or p_amount_minor<1
     or p_currency is null or p_currency<>'USD' then
    raise exception 'Invalid OPT Gateway webhook fields';
  end if;

  insert into public.ks3_flexmobile_webhook_receipts
    (provider,provider_event_id,payload_hash,result)
  values ('opt_gateway',p_event_id,p_payload_hash,'received')
  on conflict (provider,provider_event_id) do nothing;

  get diagnostics v_rows = row_count;
  if v_rows=0 then
    select * into v_receipt
    from public.ks3_flexmobile_webhook_receipts
    where provider='opt_gateway' and provider_event_id=p_event_id;

    if v_receipt.payload_hash<>p_payload_hash then
      raise exception 'OPT Gateway event id was reused with a different payload';
    end if;

    return jsonb_build_object('accepted',true,'duplicate',true,'result',v_receipt.result);
  end if;

  select * into v_intent
  from public.ks3_checkout_intents
  where provider_reference=p_reference and provider='opt_gateway'
  for update;

  if not found then
    update public.ks3_flexmobile_webhook_receipts
    set result='rejected',processed_at=now()
    where provider='opt_gateway' and provider_event_id=p_event_id;
    return jsonb_build_object('accepted',false,'result','unknown_reference');
  end if;

  if v_intent.amount_minor<>p_amount_minor or v_intent.currency<>p_currency then
    update public.ks3_checkout_intents
    set status='review_required',failure_code='amount_or_currency_mismatch',updated_at=now()
    where id=v_intent.id and status<>'succeeded';

    update public.ks3_flexmobile_webhook_receipts
    set result='rejected',processed_at=now()
    where provider='opt_gateway' and provider_event_id=p_event_id;

    return jsonb_build_object('accepted',false,'result','review_required');
  end if;

  if p_event_type='checkout.session.completed'
     and (p_session_id is null or p_session_id<>v_intent.provider_session_id) then
    update public.ks3_checkout_intents
    set status='review_required',failure_code='session_id_mismatch',updated_at=now()
    where id=v_intent.id and status<>'succeeded';

    update public.ks3_flexmobile_webhook_receipts
    set result='rejected',processed_at=now()
    where provider='opt_gateway' and provider_event_id=p_event_id;

    return jsonb_build_object('accepted',false,'result','review_required');
  end if;

  if v_intent.status='succeeded' then
    update public.ks3_flexmobile_webhook_receipts
    set result='processed',processed_at=now()
    where provider='opt_gateway' and provider_event_id=p_event_id;
    return jsonb_build_object('accepted',true,'duplicate',true,'result','already_succeeded');
  end if;

  if p_event_type in ('checkout.session.completed','payment.succeeded') then
    if v_intent.status<>'checkout_created' then
      update public.ks3_checkout_intents
      set status='review_required',failure_code='success_event_for_unattached_checkout',updated_at=now()
      where id=v_intent.id;

      update public.ks3_flexmobile_webhook_receipts
      set result='rejected',processed_at=now()
      where provider='opt_gateway' and provider_event_id=p_event_id;

      return jsonb_build_object('accepted',false,'result','review_required');
    end if;

    insert into public.ks3_subscriptions (
      school_id,school_subscriber_user_id,parent_user_id,plan_id,status,
      current_period_start,current_period_end,cancel_at_period_end,provider,
      provider_customer_ref,provider_subscription_ref
    )
    values (
      v_intent.school_id,v_intent.payer_user_id,null,v_intent.plan_id,'active',
      now(),now()+make_interval(months=>v_intent.billing_period_months),
      false,'opt_gateway',null,v_intent.provider_reference
    )
    returning id into v_subscription_id;

    insert into public.ks3_flexmobile_transactions (
      subscription_id,provider,provider_event_id,idempotency_key,
      amount_minor,currency,status,signature_verified,processed_at
    )
    values (
      v_subscription_id,'opt_gateway',p_event_id,v_intent.provider_reference,
      v_intent.amount_minor,v_intent.currency,'succeeded',true,now()
    );

    update public.ks3_checkout_intents
    set status='succeeded',
        provider_event_id=p_event_id,
        subscription_id=v_subscription_id,
        completed_at=now(),
        updated_at=now(),
        failure_code=null
    where id=v_intent.id;

    update public.ks3_flexmobile_webhook_receipts
    set result='processed',processed_at=now()
    where provider='opt_gateway' and provider_event_id=p_event_id;

    return jsonb_build_object(
      'accepted',true,'result','succeeded',
      'subscription_id',v_subscription_id,'school_id',v_intent.school_id
    );
  end if;

  v_target_status := case p_event_type
    when 'checkout.session.expired' then 'expired'
    when 'checkout.session.cancelled' then 'cancelled'
    when 'payment.expired' then 'expired'
    when 'payment.cancelled' then 'cancelled'
    when 'payment.failed' then 'failed'
    when 'payment.review_required' then 'review_required'
    else null
  end;

  if v_target_status is not null and v_intent.status<>'succeeded' then
    update public.ks3_checkout_intents
    set status=v_target_status,updated_at=now()
    where id=v_intent.id;
  end if;

  update public.ks3_flexmobile_webhook_receipts
  set result='processed',processed_at=now()
  where provider='opt_gateway' and provider_event_id=p_event_id;

  return jsonb_build_object('accepted',true,'result',coalesce(v_target_status,'ignored'),'reference',p_reference);
end;
$function$;

revoke all on function public.ks3_create_checkout_intent(uuid,uuid,smallint,uuid)
  from public,anon,authenticated;
revoke all on function public.ks3_attach_opt_checkout_session(uuid,text,text)
  from public,anon,authenticated;
revoke all on function public.ks3_process_opt_checkout_webhook(text,text,text,text,bigint,text,text)
  from public,anon,authenticated;

grant execute on function public.ks3_create_checkout_intent(uuid,uuid,smallint,uuid) to service_role;
grant execute on function public.ks3_attach_opt_checkout_session(uuid,text,text) to service_role;
grant execute on function public.ks3_process_opt_checkout_webhook(text,text,text,text,bigint,text,text) to service_role;

do $verify$
begin
  if has_table_privilege('anon','public.ks3_checkout_intents','SELECT')
     or has_table_privilege('authenticated','public.ks3_checkout_intents','SELECT')
     or not has_table_privilege('service_role','public.ks3_checkout_intents','SELECT')
     or has_function_privilege('anon','public.ks3_create_checkout_intent(uuid,uuid,smallint,uuid)','EXECUTE')
     or has_function_privilege('authenticated','public.ks3_create_checkout_intent(uuid,uuid,smallint,uuid)','EXECUTE')
     or not has_function_privilege('service_role','public.ks3_create_checkout_intent(uuid,uuid,smallint,uuid)','EXECUTE')
     or has_function_privilege('anon','public.ks3_process_opt_checkout_webhook(text,text,text,text,bigint,text,text)','EXECUTE')
     or has_function_privilege('authenticated','public.ks3_process_opt_checkout_webhook(text,text,text,text,bigint,text,text)','EXECUTE')
     or not has_function_privilege('service_role','public.ks3_process_opt_checkout_webhook(text,text,text,text,bigint,text,text)','EXECUTE') then
    raise exception 'OPT checkout intents or RPC privileges are not correctly scoped';
  end if;
end
$verify$;

commit;
