-- Tighten the server-only document table to the CRUD privileges used by handlers.
REVOKE ALL ON TABLE public.documents_eleves FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.documents_eleves TO service_role;
