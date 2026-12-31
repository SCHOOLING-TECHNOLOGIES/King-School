-- Keep the private document table accessible only to trusted server handlers.
-- CRUD is sufficient; maintenance/ownership-related table privileges are not used.
REVOKE ALL ON TABLE public.documents_eleves FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.documents_eleves TO service_role;
