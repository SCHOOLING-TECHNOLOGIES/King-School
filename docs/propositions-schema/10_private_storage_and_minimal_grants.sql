-- PROPOSITION ONLY — not applied to the live database.
-- This project uses a trusted server-side service-role client for dossier operations.
-- No Storage policy is added for anon/authenticated: service_role bypasses Storage RLS.
-- Every operation must remain behind an authenticated server function that validates
-- account status, role, active tenant, student/document ownership and tenant-prefixed path.

insert into storage.buckets
  (id, name, public, file_size_limit, allowed_mime_types)
values
  ('dossiers-eleves', 'dossiers-eleves', false, 10485760,
   array['image/jpeg', 'application/pdf'])
on conflict (id) do nothing;

do $check$
declare
  v_public boolean;
  v_limit bigint;
  v_types text[];
begin
  select public, file_size_limit, allowed_mime_types
    into v_public, v_limit, v_types
    from storage.buckets
   where id = 'dossiers-eleves';

  if not found then
    raise exception 'Bucket dossiers-eleves absent après provisionnement';
  end if;
  if v_public then
    raise exception 'Bucket dossiers-eleves ne doit jamais être public';
  end if;
  if v_limit is distinct from 10485760 then
    raise exception 'La limite du bucket dossiers-eleves doit être revue avant activation';
  end if;
  if v_types is distinct from array['image/jpeg', 'application/pdf']::text[] then
    raise exception 'Les MIME types du bucket dossiers-eleves doivent être revus avant activation';
  end if;
end
$check$;

-- Remove only privileges unnecessary to application roles; preserve existing CRUD
-- grants because the app still uses authenticated PostgREST/RLS for business tables.
revoke truncate, references, trigger, maintain
  on all tables in schema public
  from anon, authenticated;

-- Prevent the same excess table privileges from returning on objects created
-- by the role executing this migration (normally postgres).
alter default privileges in schema public
  revoke truncate, references, trigger, maintain on tables from anon, authenticated;

-- Managed Supabase note: supabase_admin owns a separate default ACL. The
-- migration role postgres may not have permission to ALTER DEFAULT PRIVILEGES
-- FOR ROLE supabase_admin. Verify that ACL separately with the owning/provider
-- role; do not assume the statement above changes supabase_admin defaults.

-- IMPORTANT: review current/global Storage max upload size before applying the 10 MiB cap.
-- Do not create broad storage.objects policies: service_role is the only current storage actor.
