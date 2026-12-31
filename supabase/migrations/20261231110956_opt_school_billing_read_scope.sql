-- School-only billing visibility: remove the legacy Parent path and support
-- the active school Prefet (dir) or Administrative Director (admin).
-- No checkout/payment writes are performed by this migration.

begin;

drop policy if exists ks3_school_or_parent_reads_own_subscription
  on public.ks3_subscriptions;
create policy ks3_school_payer_reads_own_subscription
  on public.ks3_subscriptions
  for select
  to authenticated
  using (
    school_id is not null
    and parent_user_id is null
    and school_subscriber_user_id = (select auth.uid())
    and exists (
      select 1
      from public.user_roles ur
      join public.profiles pr on pr.id = ur.user_id and pr.actif = true
      join public.etablissements e on e.id = ur.etablissement_id and e.actif = true
      where ur.user_id = (select auth.uid())
        and ur.etablissement_id = ks3_subscriptions.school_id
        and ur.role in ('dir'::public.app_role, 'admin'::public.app_role)
    )
  );

drop policy if exists ks3_transaction_read_subscription_owner
  on public.ks3_flexmobile_transactions;
create policy ks3_transaction_read_school_payer
  on public.ks3_flexmobile_transactions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.ks3_subscriptions s
      join public.user_roles ur
        on ur.user_id = (select auth.uid())
       and ur.etablissement_id = s.school_id
      join public.profiles pr
        on pr.id = ur.user_id and pr.actif = true
      join public.etablissements e
        on e.id = ur.etablissement_id and e.actif = true
      where s.id = ks3_flexmobile_transactions.subscription_id
        and s.school_id is not null
        and s.parent_user_id is null
        and s.school_subscriber_user_id = (select auth.uid())
        and ur.role in ('dir'::public.app_role, 'admin'::public.app_role)
    )
  );

drop policy if exists ks3_plans_read_active
  on public.ks3_subscription_plans;
create policy ks3_plans_read_active_school_payer
  on public.ks3_subscription_plans
  for select
  to authenticated
  using (
    active
    and exists (
      select 1
      from public.user_roles ur
      join public.profiles pr on pr.id = ur.user_id and pr.actif = true
      join public.etablissements e on e.id = ur.etablissement_id and e.actif = true
      where ur.user_id = (select auth.uid())
        and ur.role in ('dir'::public.app_role, 'admin'::public.app_role)
    )
  );

do $verify$
begin
  if not (select relrowsecurity from pg_class where oid='public.ks3_subscriptions'::regclass)
     or not (select relrowsecurity from pg_class where oid='public.ks3_flexmobile_transactions'::regclass)
     or not (select relrowsecurity from pg_class where oid='public.ks3_subscription_plans'::regclass) then
    raise exception 'Billing RLS must remain enabled';
  end if;

  if has_table_privilege('anon','public.ks3_subscriptions','SELECT')
     or has_table_privilege('anon','public.ks3_flexmobile_transactions','SELECT')
     or has_table_privilege('anon','public.ks3_subscription_plans','SELECT') then
    raise exception 'Anonymous billing reads must remain denied';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname='public'
      and tablename in ('ks3_subscriptions','ks3_flexmobile_transactions','ks3_subscription_plans')
      and (
        coalesce(qual,'') ilike '%parent_user_id =%'
        or coalesce(qual,'') ilike '%role = ''parent''%'
      )
  ) then
    raise exception 'Legacy Parent billing policy remains';
  end if;

  if has_table_privilege('authenticated','public.ks3_subscriptions','INSERT')
     or has_table_privilege('authenticated','public.ks3_subscriptions','UPDATE')
     or has_table_privilege('authenticated','public.ks3_subscriptions','DELETE')
     or has_table_privilege('authenticated','public.ks3_flexmobile_transactions','INSERT')
     or has_table_privilege('authenticated','public.ks3_flexmobile_transactions','UPDATE')
     or has_table_privilege('authenticated','public.ks3_flexmobile_transactions','DELETE') then
    raise exception 'Authenticated users must not write billing rows directly';
  end if;
end
$verify$;

commit;
