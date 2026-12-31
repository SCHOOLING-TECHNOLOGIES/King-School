-- Applied in Security Lab under ledger version 20261231105631.
-- Quarantine provider response uncertainty to prevent an automatic second checkout.
-- Only service_role can change an intent to manual-review state.

begin;

create or replace function public.ks3_mark_checkout_intent_review(
  p_intent_id uuid,
  p_failure_code text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $function$
declare
  v_status text;
  v_code text;
begin
  if p_intent_id is null then
    raise exception 'Checkout intent id is required';
  end if;

  v_code := case
    when p_failure_code in (
      'provider_request_uncertain',
      'provider_rejected',
      'invalid_gateway_response',
      'gateway_amount_mismatch',
      'checkout_session_persist_failed',
      'checkout_response_unavailable'
    ) then p_failure_code
    else 'checkout_requires_manual_review'
  end;

  update public.ks3_checkout_intents
  set status='review_required',
      failure_code=v_code,
      updated_at=now()
  where id=p_intent_id
    and status in ('created','checkout_created');

  if found then
    return jsonb_build_object('marked',true,'status','review_required','failure_code',v_code);
  end if;

  select status into v_status from public.ks3_checkout_intents where id=p_intent_id;
  return jsonb_build_object('marked',false,'status',v_status);
end;
$function$;

revoke all on function public.ks3_mark_checkout_intent_review(uuid,text)
  from public,anon,authenticated;
grant execute on function public.ks3_mark_checkout_intent_review(uuid,text)
  to service_role;

do $verify$
begin
  if has_function_privilege('anon','public.ks3_mark_checkout_intent_review(uuid,text)','EXECUTE')
     or has_function_privilege('authenticated','public.ks3_mark_checkout_intent_review(uuid,text)','EXECUTE')
     or not has_function_privilege('service_role','public.ks3_mark_checkout_intent_review(uuid,text)','EXECUTE') then
    raise exception 'Checkout quarantine RPC permissions are not correctly scoped';
  end if;
end
$verify$;

commit;
