-- Supporting indexes for the three FK columns introduced by the OPT checkout ledger.
begin;

create index if not exists ixfk_ks3_checkout_intents_payer_user_id
  on public.ks3_checkout_intents(payer_user_id);
create index if not exists ixfk_ks3_checkout_intents_plan_id
  on public.ks3_checkout_intents(plan_id);
create index if not exists ixfk_ks3_checkout_intents_subscription_id
  on public.ks3_checkout_intents(subscription_id);

do $verify$
begin
  if to_regclass('public.ixfk_ks3_checkout_intents_payer_user_id') is null
     or to_regclass('public.ixfk_ks3_checkout_intents_plan_id') is null
     or to_regclass('public.ixfk_ks3_checkout_intents_subscription_id') is null then
    raise exception 'All three checkout intent foreign-key indexes must exist';
  end if;
end
$verify$;

commit;
