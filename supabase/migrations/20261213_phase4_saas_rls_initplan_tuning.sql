drop policy if exists ks3_school_or_parent_reads_own_subscription on public.ks3_subscriptions;
create policy ks3_school_or_parent_reads_own_subscription on public.ks3_subscriptions for select to authenticated using (
  (parent_user_id = (select auth.uid()) and exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'parent'::public.app_role))
  or (school_id is not null and school_subscriber_user_id = (select auth.uid()) and exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.etablissement_id = ks3_subscriptions.school_id and ur.role = 'dir'::public.app_role))
);
drop policy if exists ks3_quota_definitions_read_relevant on public.ks3_quota_definitions;
create policy ks3_quota_definitions_read_relevant on public.ks3_quota_definitions for select to authenticated using (
  (audience = 'parent' and exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'parent'::public.app_role))
  or (audience = 'school' and exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'dir'::public.app_role))
);
drop policy if exists ks3_quota_usage_read_own on public.ks3_quota_usage;
create policy ks3_quota_usage_read_own on public.ks3_quota_usage for select to authenticated using (
  (parent_user_id = (select auth.uid()) and exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'parent'::public.app_role))
  or (school_id is not null and school_subscriber_user_id = (select auth.uid()) and exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.etablissement_id = ks3_quota_usage.school_id and ur.role = 'dir'::public.app_role))
);
drop policy if exists ks3_transaction_read_subscription_owner on public.ks3_flexmobile_transactions;
create policy ks3_transaction_read_subscription_owner on public.ks3_flexmobile_transactions for select to authenticated using (
  exists (select 1 from public.ks3_subscriptions s where s.id = ks3_flexmobile_transactions.subscription_id and (
    (s.parent_user_id = (select auth.uid()) and exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'parent'::public.app_role))
    or (s.school_id is not null and s.school_subscriber_user_id = (select auth.uid()) and exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.etablissement_id = s.school_id and ur.role = 'dir'::public.app_role))
  ))
);