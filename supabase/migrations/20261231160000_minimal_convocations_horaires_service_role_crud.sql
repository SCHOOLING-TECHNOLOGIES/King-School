-- Keep Convocations and Horaires accessible only through the authenticated Edge Function.
-- The Edge Function uses service_role after validating the caller JWT and tenant scope.
-- Do not grant REFERENCES, TRIGGER or TRUNCATE to service_role.

revoke all privileges on table public.convocations from service_role;
grant select, insert, update, delete on table public.convocations to service_role;

revoke all privileges on table public.horaires_cours from service_role;
grant select, insert, update, delete on table public.horaires_cours to service_role;

revoke all privileges on table public.convocations from anon, authenticated;
revoke all privileges on table public.horaires_cours from anon, authenticated;
