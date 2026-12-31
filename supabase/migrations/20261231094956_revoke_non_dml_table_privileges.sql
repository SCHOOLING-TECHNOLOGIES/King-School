-- Security hardening: preserve existing CRUD grants, remove elevated table privileges.
-- This migration is reviewed and validated in Security Lab first.
begin;

revoke truncate, references, trigger, maintain
on all tables in schema public
from anon, authenticated, service_role;

alter default privileges for role postgres in schema public
revoke truncate, references, trigger, maintain
on tables
from anon, authenticated, service_role;

do $$
declare
  v_table record;
  v_role text;
begin
  for v_table in
    select c.oid, n.nspname, c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'v', 'm', 'f')
  loop
    foreach v_role in array array['anon', 'authenticated', 'service_role'] loop
      if has_table_privilege(v_role, v_table.oid, 'TRUNCATE')
         or has_table_privilege(v_role, v_table.oid, 'REFERENCES')
         or has_table_privilege(v_role, v_table.oid, 'TRIGGER')
         or has_table_privilege(v_role, v_table.oid, 'MAINTAIN') then
        raise exception 'Non-DML privilege remains for role % on %.%', v_role, v_table.nspname, v_table.relname;
      end if;
    end loop;
  end loop;
end
$$;

commit;
