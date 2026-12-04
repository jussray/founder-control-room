-- Isolated Neon preview assertion for the historical Think Tank vault creation.
-- This runs after the Neon-only auth compatibility fixture. It does not prove
-- a live Supabase identity or authorize use of real data.
-- The separate 20261121052729 assertion checks post-revoke table privileges.
DO $$
DECLARE
  target regclass := to_regclass('public.think_tank_idea_records');
  expected_role oid := (SELECT oid FROM pg_roles WHERE rolname = 'authenticated');
BEGIN
  IF target IS NULL THEN RAISE EXCEPTION 'Think Tank vault table missing'; END IF;
  IF to_regclass('auth.users') IS NULL THEN RAISE EXCEPTION 'Auth compatibility table missing'; END IF;
  IF expected_role IS NULL THEN RAISE EXCEPTION 'Authenticated role missing'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class WHERE oid = target AND relrowsecurity AND relforcerowsecurity
  ) THEN
    RAISE EXCEPTION 'Think Tank vault forced RLS missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = target AND confrelid = 'auth.users'::regclass AND contype = 'f'
  ) THEN
    RAISE EXCEPTION 'Think Tank owner foreign key missing';
  END IF;
  IF (SELECT count(*) FROM pg_policy WHERE polrelid = target) <> 3 THEN
    RAISE EXCEPTION 'Unexpected Think Tank policy count';
  END IF;
  IF (
    SELECT count(*) FROM pg_policy
    WHERE polrelid = target
      AND polroles = ARRAY[expected_role]
      AND polcmd IN ('r', 'a', 'w')
      AND (polqual IS NULL OR (
        pg_get_expr(polqual, polrelid) LIKE '%auth.uid()%'
        AND pg_get_expr(polqual, polrelid) LIKE '%is_anonymous%'
      ))
      AND (polwithcheck IS NULL OR (
        pg_get_expr(polwithcheck, polrelid) LIKE '%auth.uid()%'
        AND pg_get_expr(polwithcheck, polrelid) LIKE '%is_anonymous%'
      ))
  ) <> 3 THEN
    RAISE EXCEPTION 'Think Tank owner or anonymous-user policy mismatch';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policy WHERE polrelid = target AND polcmd = 'd'
  ) THEN
    RAISE EXCEPTION 'Think Tank vault must not permit DELETE';
  END IF;
END;
$$;
