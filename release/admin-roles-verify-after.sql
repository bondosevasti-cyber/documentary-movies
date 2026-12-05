-- Verification query: Run AFTER admin_roles migration
-- This confirms admin_users table and RLS policies were created correctly

-- 1. Verify admin_users table exists
SELECT 
  'ADMIN_USERS TABLE' as check_type,
  table_name,
  EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'admin_users' AND column_name = 'user_id'
  ) as has_user_id_column,
  EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'admin_users' AND column_name = 'email'
  ) as has_email_column
FROM information_schema.tables
WHERE table_schema = 'public' AND table_name = 'admin_users';

-- Expected: 1 row with both columns = true

-- 2. Verify is_admin() function exists
SELECT 
  'IS_ADMIN FUNCTION' as check_type,
  routine_name,
  routine_type,
  security_type
FROM information_schema.routines
WHERE routine_schema = 'public' 
  AND routine_name = 'is_admin';

-- Expected: 1 row, security_type = DEFINER

-- 3. Verify RLS is enabled on content tables
SELECT 
  'RLS STATUS' as check_type,
  tablename,
  rowsecurity as rls_enabled
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('movies', 'short_videos', 'articles', 'admin_users')
ORDER BY tablename;

-- Expected: All tables show rls_enabled = true

-- 4. Verify admin policies on content tables
SELECT 
  'CONTENT POLICIES' as check_type,
  tablename,
  policyname,
  permissive,
  roles,
  cmd
FROM pg_policies
WHERE tablename IN ('movies', 'short_videos', 'articles')
  AND policyname LIKE '%admin%'
ORDER BY tablename, policyname;

-- Expected: 
-- movies:        movies_admin_write        | permissive | {authenticated} | *
-- short_videos:  videos_admin_write        | permissive | {authenticated} | *
-- articles:      articles_admin_write      | permissive | {authenticated} | *

-- 5. Verify enhanced Storage policies (episode-images)
SELECT 
  'STORAGE POLICIES' as check_type,
  policyname,
  permissive,
  roles,
  cmd,
  CASE 
    WHEN qual LIKE '%is_admin%' THEN 'Has admin check'
    ELSE 'No admin check'
  END as admin_check_status
FROM pg_policies
WHERE tablename = 'objects'
  AND schemaname = 'storage'
  AND policyname LIKE 'episode_artwork%'
ORDER BY policyname;

-- Expected: upload, update, delete policies should have "Has admin check"

-- 6. Count existing admins (should be 0 initially)
SELECT 
  'ADMIN COUNT' as check_type,
  COUNT(*) as total_admins
FROM public.admin_users;

-- Expected: 0 (no admins yet - you need to add the first one manually)

-- ===== SUMMARY =====
-- If all queries above return expected results, the migration succeeded.
-- Next step: Add your first admin user (see GRANT_ADMIN_ACCESS.md)
