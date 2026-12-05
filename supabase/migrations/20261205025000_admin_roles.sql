-- Admin roles and permissions (MANDATORY for Production)
-- This migration adds database-level admin role checking for ALL content management.
-- Deploy this AFTER episode_artwork_storage.sql and BEFORE HMAC migration.

BEGIN;

-- ===== 1. Admin Users Table =====

CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES auth.users(id),
  notes text,
  CONSTRAINT valid_email CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}$')
);

-- Index for fast admin checks
CREATE INDEX IF NOT EXISTS idx_admin_users_user_id ON public.admin_users(user_id);

-- Enable RLS on admin_users
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

-- Only admins can view the admin list
DROP POLICY IF EXISTS admin_users_read ON public.admin_users;
CREATE POLICY admin_users_read ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (
    -- User can see their own admin status, or they are already an admin
    auth.uid() = user_id 
    OR EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid())
  );

-- Only existing admins can grant/revoke admin privileges
DROP POLICY IF EXISTS admin_users_write ON public.admin_users;
CREATE POLICY admin_users_write ON public.admin_users
  FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

-- ===== 2. Admin Check Function =====

-- Helper function to check if current user is admin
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

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ===== 3. Content Tables RLS (movies, short_videos, articles) =====

-- Check if content tables exist and enable RLS
DO $$ 
BEGIN
  -- Enable RLS on movies
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'movies') THEN
    ALTER TABLE public.movies ENABLE ROW LEVEL SECURITY;
    
    -- Public read for published content
    DROP POLICY IF EXISTS movies_public_read ON public.movies;
    CREATE POLICY movies_public_read ON public.movies
      FOR SELECT
      TO public
      USING (published = true);
    
    -- Admin-only write
    DROP POLICY IF EXISTS movies_admin_write ON public.movies;
    CREATE POLICY movies_admin_write ON public.movies
      FOR ALL
      TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;

  -- Enable RLS on short_videos
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'short_videos') THEN
    ALTER TABLE public.short_videos ENABLE ROW LEVEL SECURITY;
    
    DROP POLICY IF EXISTS videos_public_read ON public.short_videos;
    CREATE POLICY videos_public_read ON public.short_videos
      FOR SELECT
      TO public
      USING (published = true);
    
    DROP POLICY IF EXISTS videos_admin_write ON public.short_videos;
    CREATE POLICY videos_admin_write ON public.short_videos
      FOR ALL
      TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;

  -- Enable RLS on articles
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'articles') THEN
    ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
    
    DROP POLICY IF EXISTS articles_public_read ON public.articles;
    CREATE POLICY articles_public_read ON public.articles
      FOR SELECT
      TO public
      USING (published = true);
    
    DROP POLICY IF EXISTS articles_admin_write ON public.articles;
    CREATE POLICY articles_admin_write ON public.articles
      FOR ALL
      TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;
END $$;

-- ===== 4. Enhanced Storage Policies (episode-images) =====

-- Update episode artwork upload to require admin status
DROP POLICY IF EXISTS episode_artwork_upload ON storage.objects;
CREATE POLICY episode_artwork_upload ON storage.objects 
  FOR INSERT 
  TO authenticated
  WITH CHECK (
    bucket_id = 'episode-images' 
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_admin()
  );

-- Update episode artwork update to require admin status
DROP POLICY IF EXISTS episode_artwork_update ON storage.objects;
CREATE POLICY episode_artwork_update ON storage.objects 
  FOR UPDATE 
  TO authenticated
  USING (
    bucket_id = 'episode-images' 
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_admin()
  )
  WITH CHECK (
    bucket_id = 'episode-images' 
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_admin()
  );

-- Update episode artwork delete to require admin status
DROP POLICY IF EXISTS episode_artwork_delete ON storage.objects;
CREATE POLICY episode_artwork_delete ON storage.objects 
  FOR DELETE 
  TO authenticated
  USING (
    bucket_id = 'episode-images' 
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.is_admin()
  );

COMMIT;

-- ===== POST-DEPLOYMENT INSTRUCTIONS =====
--
-- 1. Grant admin access to the first user (replace with actual user ID):
--    
--    INSERT INTO public.admin_users (user_id, email, notes)
--    VALUES (
--      'YOUR_USER_ID_HERE',
--      'admin@docstream.live',
--      'Initial admin user'
--    );
--
-- 2. Verify admin status:
--    
--    SELECT * FROM public.admin_users;
--    SELECT public.is_admin(); -- Should return true when logged in as admin
--
-- 3. After creating admin_users table, you can optionally enhance Storage policies:
--    
--    -- Update episode artwork upload to require admin status
--    DROP POLICY IF EXISTS episode_artwork_upload ON storage.objects;
--    CREATE POLICY episode_artwork_upload ON storage.objects 
--    FOR INSERT 
--    TO authenticated
--    WITH CHECK (
--      bucket_id = 'episode-images' 
--      AND (storage.foldername(name))[1] = auth.uid()::text
--      AND public.is_admin() -- Additional admin check
--    );
--
-- 4. Important: This is OPTIONAL and requires careful testing.
--    The base episode_artwork_storage.sql already provides user isolation.
--    This migration adds an extra layer of admin-only restriction.
--
-- 5. Rollback: If you need to remove admin enforcement:
--    
--    DROP POLICY IF EXISTS episode_artwork_upload ON storage.objects;
--    CREATE POLICY episode_artwork_upload ON storage.objects 
--    FOR INSERT 
--    TO authenticated
--    WITH CHECK (
--      bucket_id = 'episode-images' 
--      AND (storage.foldername(name))[1] = auth.uid()::text
--    );
--    
--    DROP FUNCTION IF EXISTS public.is_admin();
--    DROP TABLE IF EXISTS public.admin_users CASCADE;
