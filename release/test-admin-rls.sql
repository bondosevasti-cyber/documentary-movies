-- Local PostgreSQL test for Admin RLS isolation
-- Run this to verify admin authorization works correctly
-- Usage: docker exec docstream-pg-test psql -U postgres -f /test/test-admin-rls.sql

\set ON_ERROR_STOP on

-- ===== Setup Test Environment =====

CREATE TEMP TABLE test_results (test_name text, result text);

-- Create roles
DO $$ BEGIN
  CREATE ROLE anon;
  CREATE ROLE authenticated;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Create auth schema and mock users table
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY,
  email text UNIQUE
);

-- Insert test users
INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-1111-1111-111111111111', 'admin@docstream.test'),
  ('99999999-9999-9999-9999-999999999999', 'user@docstream.test')
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION auth.uid() 
RETURNS uuid 
LANGUAGE sql STABLE 
AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION auth.role() 
RETURNS text 
LANGUAGE sql STABLE 
AS $$
  SELECT current_user::text
$$;

GRANT USAGE ON SCHEMA auth TO public;

-- ===== Run Admin Roles Migration =====

-- Inline migration content (modified to work with mock auth)
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES auth.users(id),
  notes text,
  CONSTRAINT valid_email CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}$')
);

CREATE INDEX IF NOT EXISTS idx_admin_users_user_id ON public.admin_users(user_id);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_users_read ON public.admin_users;
CREATE POLICY admin_users_read ON public.admin_users
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS admin_users_write ON public.admin_users;
CREATE POLICY admin_users_write ON public.admin_users
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 
    FROM public.admin_users 
    WHERE user_id = auth.uid()
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- Create test content tables
CREATE TABLE IF NOT EXISTS public.movies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  published boolean DEFAULT false,
  seasons jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.short_videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  published boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  published boolean DEFAULT false,
  content text,
  created_at timestamptz DEFAULT now()
);

-- Apply RLS
ALTER TABLE public.movies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.short_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;

-- Grant SELECT to anon and authenticated
GRANT SELECT ON public.movies TO anon, authenticated;
GRANT SELECT ON public.short_videos TO anon, authenticated;
GRANT SELECT ON public.articles TO anon, authenticated;

-- Grant INSERT/UPDATE/DELETE to authenticated only
GRANT INSERT, UPDATE, DELETE ON public.movies TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.short_videos TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.articles TO authenticated;

DROP POLICY IF EXISTS movies_public_read ON public.movies;
CREATE POLICY movies_public_read ON public.movies FOR SELECT TO public USING (published = true);

DROP POLICY IF EXISTS movies_admin_write ON public.movies;
CREATE POLICY movies_admin_write ON public.movies FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS videos_public_read ON public.short_videos;
CREATE POLICY videos_public_read ON public.short_videos FOR SELECT TO public USING (published = true);

DROP POLICY IF EXISTS videos_admin_write ON public.short_videos;
CREATE POLICY videos_admin_write ON public.short_videos FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS articles_public_read ON public.articles;
CREATE POLICY articles_public_read ON public.articles FOR SELECT TO public USING (published = true);

DROP POLICY IF EXISTS articles_admin_write ON public.articles;
CREATE POLICY articles_admin_write ON public.articles FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Create test admin
INSERT INTO public.admin_users (user_id, email, notes)
VALUES (
  '11111111-1111-1111-1111-111111111111',
  'admin@docstream.test',
  'Test admin user'
) ON CONFLICT (user_id) DO NOTHING;

-- Create test content
INSERT INTO public.movies (id, title, published) VALUES
  ('22222222-2222-2222-2222-222222222222', 'Published Movie', true),
  ('33333333-3333-3333-3333-333333333333', 'Draft Movie', false);

INSERT INTO public.short_videos (id, title, published) VALUES
  ('44444444-4444-4444-4444-444444444444', 'Published Video', true),
  ('55555555-5555-5555-5555-555555555555', 'Draft Video', false);

-- ===== Test 1: Anonymous user can read published content =====
SET ROLE anon;

DO $$
DECLARE
  movie_count int;
  video_count int;
BEGIN
  SELECT COUNT(*) INTO movie_count FROM public.movies;
  SELECT COUNT(*) INTO video_count FROM public.short_videos;
  
  IF movie_count = 1 AND video_count = 1 THEN
    INSERT INTO test_results VALUES ('Anonymous: read published only', 'PASS');
  ELSE
    INSERT INTO test_results VALUES ('Anonymous: read published only', 'FAIL - saw ' || movie_count || ' movies, ' || video_count || ' videos');
  END IF;
END $$;

RESET ROLE;

-- ===== Test 2: Anonymous user cannot write =====
SET ROLE anon;

DO $$
BEGIN
  BEGIN
    INSERT INTO public.movies (title, published) VALUES ('Hacked Movie', true);
    INSERT INTO test_results VALUES ('Anonymous: write blocked', 'FAIL - insert succeeded');
  EXCEPTION WHEN insufficient_privilege THEN
    INSERT INTO test_results VALUES ('Anonymous: write blocked', 'PASS');
  END;
END $$;

RESET ROLE;

-- ===== Test 3: Authenticated non-admin cannot write =====
SET ROLE authenticated;
SET request.jwt.claim.sub = '99999999-9999-9999-9999-999999999999'; -- Non-admin user

DO $$
DECLARE
  is_admin_result boolean;
BEGIN
  SELECT public.is_admin() INTO is_admin_result;
  
  IF is_admin_result = false THEN
    BEGIN
      INSERT INTO public.movies (title, published) VALUES ('Non-admin Movie', true);
      INSERT INTO test_results VALUES ('Non-admin: write blocked', 'FAIL - insert succeeded');
    EXCEPTION WHEN insufficient_privilege THEN
      INSERT INTO test_results VALUES ('Non-admin: write blocked', 'PASS');
    END;
  ELSE
    INSERT INTO test_results VALUES ('Non-admin: write blocked', 'FAIL - is_admin() returned true');
  END IF;
END $$;

RESET ROLE;

-- ===== Test 4: Admin can write =====
SET ROLE authenticated;
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111'; -- Admin user

DO $$
DECLARE
  is_admin_result boolean;
  inserted_id uuid;
BEGIN
  SELECT public.is_admin() INTO is_admin_result;
  
  IF is_admin_result = true THEN
    BEGIN
      INSERT INTO public.movies (title, published) VALUES ('Admin Movie', false) RETURNING id INTO inserted_id;
      
      IF inserted_id IS NOT NULL THEN
        INSERT INTO test_results VALUES ('Admin: write allowed', 'PASS');
      ELSE
        INSERT INTO test_results VALUES ('Admin: write allowed', 'FAIL - no ID returned');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO test_results VALUES ('Admin: write allowed', 'FAIL - ' || SQLERRM);
    END;
  ELSE
    INSERT INTO test_results VALUES ('Admin: write allowed', 'FAIL - is_admin() returned false');
  END IF;
END $$;

RESET ROLE;

-- ===== Test 5: Admin can update =====
SET ROLE authenticated;
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

DO $$
DECLARE
  updated_rows int;
BEGIN
  UPDATE public.movies 
  SET title = 'Updated by Admin' 
  WHERE id = '33333333-3333-3333-3333-333333333333';
  
  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  
  IF updated_rows = 1 THEN
    INSERT INTO test_results VALUES ('Admin: update allowed', 'PASS');
  ELSE
    INSERT INTO test_results VALUES ('Admin: update allowed', 'FAIL - updated ' || updated_rows || ' rows');
  END IF;
END $$;

RESET ROLE;

-- ===== Test 6: Admin can delete =====
SET ROLE authenticated;
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

DO $$
DECLARE
  deleted_rows int;
BEGIN
  DELETE FROM public.movies WHERE id = '33333333-3333-3333-3333-333333333333';
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  
  IF deleted_rows = 1 THEN
    INSERT INTO test_results VALUES ('Admin: delete allowed', 'PASS');
  ELSE
    INSERT INTO test_results VALUES ('Admin: delete allowed', 'FAIL - deleted ' || deleted_rows || ' rows');
  END IF;
END $$;

RESET ROLE;

-- ===== Test 7: Admin can see all content (published + drafts) =====
SET ROLE authenticated;
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

DO $$
DECLARE
  total_movies int;
BEGIN
  SELECT COUNT(*) INTO total_movies FROM public.movies;
  
  -- Should see: Published Movie + Admin Movie = 2 (Draft Movie was deleted in test 6)
  IF total_movies >= 2 THEN
    INSERT INTO test_results VALUES ('Admin: see all content', 'PASS');
  ELSE
    INSERT INTO test_results VALUES ('Admin: see all content', 'FAIL - saw only ' || total_movies || ' movies');
  END IF;
END $$;

RESET ROLE;

-- ===== Display Results =====
\echo ''
\echo '===== RLS Test Results ====='
SELECT 
  test_name,
  result,
  CASE WHEN result = 'PASS' THEN '✅' ELSE '❌' END as status
FROM test_results
ORDER BY test_name;

-- Count results
SELECT 
  COUNT(*) FILTER (WHERE result = 'PASS') as passed,
  COUNT(*) FILTER (WHERE result != 'PASS') as failed,
  COUNT(*) as total
FROM test_results;

-- Final verdict
DO $$
DECLARE
  failed_count int;
BEGIN
  SELECT COUNT(*) INTO failed_count FROM test_results WHERE result != 'PASS';
  
  IF failed_count = 0 THEN
    RAISE NOTICE '🎉 All tests PASSED - Admin RLS is working correctly';
  ELSE
    RAISE EXCEPTION '❌ % test(s) FAILED - Review RLS policies', failed_count;
  END IF;
END $$;
