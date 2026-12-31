-- Security Lab only. Never apply this file to Production.
-- Runtime code needs ordinary row operations only; TRUNCATE, REFERENCES and
-- TRIGGER allow schema-level operations and are not required by the app.
begin;

revoke truncate, references, trigger
on table public.student_counters, public.ks3_flexmobile_webhook_receipts
from service_role;

do $$
begin
  if has_table_privilege('service_role', 'public.student_counters', 'TRUNCATE')
     or has_table_privilege('service_role', 'public.student_counters', 'REFERENCES')
     or has_table_privilege('service_role', 'public.student_counters', 'TRIGGER') then
    raise exception 'Unexpected elevated privilege remains on public.student_counters';
  end if;

  if has_table_privilege('service_role', 'public.ks3_flexmobile_webhook_receipts', 'TRUNCATE')
     or has_table_privilege('service_role', 'public.ks3_flexmobile_webhook_receipts', 'REFERENCES')
     or has_table_privilege('service_role', 'public.ks3_flexmobile_webhook_receipts', 'TRIGGER') then
    raise exception 'Unexpected elevated privilege remains on public.ks3_flexmobile_webhook_receipts';
  end if;

  if not has_table_privilege('service_role', 'public.student_counters', 'SELECT')
     or not has_table_privilege('service_role', 'public.student_counters', 'INSERT')
     or not has_table_privilege('service_role', 'public.student_counters', 'UPDATE')
     or not has_table_privilege('service_role', 'public.student_counters', 'DELETE') then
    raise exception 'Expected CRUD privileges changed on public.student_counters';
  end if;

  if not has_table_privilege('service_role', 'public.ks3_flexmobile_webhook_receipts', 'SELECT')
     or not has_table_privilege('service_role', 'public.ks3_flexmobile_webhook_receipts', 'INSERT')
     or not has_table_privilege('service_role', 'public.ks3_flexmobile_webhook_receipts', 'UPDATE')
     or not has_table_privilege('service_role', 'public.ks3_flexmobile_webhook_receipts', 'DELETE') then
    raise exception 'Expected CRUD privileges changed on public.ks3_flexmobile_webhook_receipts';
  end if;
end
$$;

commit;
