DO $$
DECLARE
  p record;
  stmt text;
  roles_sql text;
  using_sql text;
  check_sql text;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname, roles, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        coalesce(qual, '') ~* '(?<!select )auth[.]uid[(][)]'
        OR coalesce(with_check, '') ~* '(?<!select )auth[.]uid[(][)]'
      )
  LOOP
    stmt := format('ALTER POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);

    IF p.roles IS NOT NULL AND cardinality(p.roles) > 0 THEN
      SELECT string_agg(
        CASE WHEN role_name = 'public' THEN 'public' ELSE format('%I', role_name) END,
        ', '
      )
      INTO roles_sql
      FROM unnest(p.roles) AS role_name;
      stmt := stmt || ' TO ' || roles_sql;
    END IF;

    using_sql := CASE
      WHEN p.qual IS NULL THEN NULL
      ELSE regexp_replace(p.qual, '(?<!select )auth[.]uid[(][)]', '(select auth.uid())', 'gi')
    END;
    check_sql := CASE
      WHEN p.with_check IS NULL THEN NULL
      ELSE regexp_replace(p.with_check, '(?<!select )auth[.]uid[(][)]', '(select auth.uid())', 'gi')
    END;

    IF using_sql IS NOT NULL THEN
      stmt := stmt || format(' USING (%s)', using_sql);
    END IF;
    IF check_sql IS NOT NULL THEN
      stmt := stmt || format(' WITH CHECK (%s)', check_sql);
    END IF;

    EXECUTE stmt;
  END LOOP;
END
$$;