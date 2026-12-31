-- Applied in Security Lab under ledger version 20261231105418.
-- A verified refund is recorded for manual billing review; it does not automatically
-- cancel the school subscription or block school data. Subscription activation is
-- serialized per school, and late or concurrent success events require review.

begin;
drop index if exists public.ks3_subscriptions_one_active_per_school_idx;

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
     or p_payload_hash is null or p_payload_hash !~ '^[a-f0-9]{64}$'
     or p_event_type is null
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

  -- A refund is not a new subscription. Cancel the school entitlement and
  -- mark the original transaction as refunded. Keep the intent in review_required
  -- so the merchant can audit the refund event without reusing the request.
  if p_event_type='payment.refunded' then
    if v_intent.status<>'succeeded' or v_intent.subscription_id is null then
      update public.ks3_checkout_intents
      set status='review_required',failure_code='refund_without_completed_subscription',updated_at=now()
      where id=v_intent.id;

      update public.ks3_flexmobile_webhook_receipts
      set result='rejected',processed_at=now()
      where provider='opt_gateway' and provider_event_id=p_event_id;

      return jsonb_build_object('accepted',false,'result','refund_requires_review');
    end if;

    -- A verified refund is recorded and flagged for manual review.
    -- Do not cancel the school entitlement automatically or block school data.

    update public.ks3_flexmobile_transactions
    set status='refunded',processed_at=now()
    where subscription_id=v_intent.subscription_id
      and provider='opt_gateway'
      and status='succeeded';

    update public.ks3_checkout_intents
    set status='review_required',failure_code='payment_refunded',provider_event_id=p_event_id,
        updated_at=now()
    where id=v_intent.id;

    update public.ks3_flexmobile_webhook_receipts
    set result='processed',processed_at=now()
    where provider='opt_gateway' and provider_event_id=p_event_id;

    return jsonb_build_object('accepted',true,'result','refund_manual_review','school_id',v_intent.school_id);
  end if;

  if v_intent.status='succeeded' then
    update public.ks3_flexmobile_webhook_receipts
    set result='processed',processed_at=now()
    where provider='opt_gateway' and provider_event_id=p_event_id;
    return jsonb_build_object('accepted',true,'duplicate',true,'result','already_succeeded');
  end if;

  if p_event_type in ('checkout.session.completed','payment.succeeded') then
    perform pg_advisory_xact_lock(hashtextextended('ks3_checkout_school:'||v_intent.school_id::text,0));
    if v_intent.expires_at is not null and v_intent.expires_at<=now() then
      update public.ks3_checkout_intents
      set status='review_required',failure_code='late_payment_after_expiry',
          provider_event_id=p_event_id,updated_at=now()
      where id=v_intent.id;
      update public.ks3_flexmobile_webhook_receipts
      set result='rejected',processed_at=now()
      where provider='opt_gateway' and provider_event_id=p_event_id;
      return jsonb_build_object('accepted',false,'result','late_payment_manual_review');
    end if;
    if exists (
      select 1 from public.ks3_subscriptions s
      where s.school_id=v_intent.school_id
        and s.status in ('trial','active','past_due')
        and s.current_period_end>now()
    ) then
      update public.ks3_checkout_intents
      set status='review_required',failure_code='another_current_subscription_exists',
          provider_event_id=p_event_id,updated_at=now()
      where id=v_intent.id;
      update public.ks3_flexmobile_webhook_receipts
      set result='rejected',processed_at=now()
      where provider='opt_gateway' and provider_event_id=p_event_id;
      return jsonb_build_object('accepted',false,'result','review_required');
    end if;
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
      'accepted',true,
      'result','succeeded',
      'subscription_id',v_subscription_id,
      'school_id',v_intent.school_id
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

  return jsonb_build_object(
    'accepted',true,
    'result',coalesce(v_target_status,'ignored'),
    'reference',p_reference
  );
end;


$function$;

revoke all on function public.ks3_process_opt_checkout_webhook(text,text,text,text,bigint,text,text)
  from public,anon,authenticated;
grant execute on function public.ks3_process_opt_checkout_webhook(text,text,text,text,bigint,text,text)
  to service_role;

do $verify$
begin
  if has_function_privilege('anon','public.ks3_process_opt_checkout_webhook(text,text,text,text,bigint,text,text)','EXECUTE')
     or has_function_privilege('authenticated','public.ks3_process_opt_checkout_webhook(text,text,text,text,bigint,text,text)','EXECUTE')
     or not has_function_privilege('service_role','public.ks3_process_opt_checkout_webhook(text,text,text,text,bigint,text,text)','EXECUTE') then
    raise exception 'OPT webhook RPC permissions are not correctly scoped';
  end if;
  if to_regclass('public.ks3_subscriptions_one_active_per_school_idx') is not null then
    raise exception 'Redundant active-only subscription index remains';
  end if;
  if to_regclass('public.ks3_one_current_school_sub') is null then
    raise exception 'The existing one-current-school-subscription guard is missing';
  end if;
end
$verify$;
commit;
