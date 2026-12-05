-- Admin roles and permissions (OPTIONAL - requires manual approval)
-- This migration adds proper admin role checking for content management.
-- Deploy this AFTER episode_artwork_storage.sql if you need database-level admin enforcement.

BEGIN;

-- Create admin_users table to track who has admin permissions
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES auth.users(id),
  notes text
);

-- Enable RLS on admin_users
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

-- Only admins can view the admin list
CREATE POLICY admin_users_read ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (
    -- User can see their own admin status, or they are already an admin
    auth.uid() = user_id 
    OR EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid())
  );

-- Only existing admins can grant admin privileges
CREATE POLICY admin_users_write ON public.admin_users
  FOR ALL
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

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
