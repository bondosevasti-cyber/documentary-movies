-- Production Pre-Deployment Check (READ-ONLY)
-- Run this BEFORE any migrations to verify current database state

-- ===== 1. Check existing Storage buckets =====
SELECT 
  'STORAGE BUCKETS' as check_type,
  id,
  name,
  public,
  file_size_limit,
  array_length(allowed_mime_types, 1) as mime_types_count,
  created_at
FROM storage.buckets
ORDER BY created_at;

-- Expected: NO episode-images bucket yet
-- If episode-images already exists, verify its configuration before proceeding

-- ===== 2. Check existing Storage policies =====
SELECT 
  'STORAGE POLICIES' as check_type,
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd
FROM pg_policies
WHERE tablename = 'objects' 
  AND schemaname = 'storage'
ORDER BY policyname;

-- Review existing policies to understand current access patterns

-- ===== 3. Check content tables and their RLS status =====
SELECT 
  'TABLE RLS STATUS' as check_type,
  schemaname,
  tablename,
  rowsecurity as rls_enabled
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('movies', 'short_videos', 'articles', 'admin_users', 'rebuild_queue', 'rebuild_outbox')
ORDER BY tablename;

-- ===== 4. Check if admin_users table exists =====
SELECT 
  'ADMIN USERS TABLE' as check_type,
  EXISTS (
    SELECT 1 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND table_name = 'admin_users'
  ) as admin_table_exists;

-- ===== 5. Check HMAC tables (if already deployed) =====
SELECT 
  'HMAC TABLES' as check_type,
  table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('hmac_replay_guard', 'rebuild_outbox')
ORDER BY table_name;

-- ===== 6. Check existing migrations =====
SELECT 
  'MIGRATION HISTORY' as check_type,
  version,
  name,
  executed_at
FROM supabase_migrations.schema_migrations
ORDER BY executed_at DESC
LIMIT 10;

-- If this query fails, migrations table doesn't exist yet (first deployment)

-- ===== 7. Count existing content =====
SELECT 
  'CONTENT COUNT' as check_type,
  'movies' as table_name,
  COUNT(*) as total,
  COUNT(*) FILTER (WHERE published = true) as published
FROM public.movies
UNION ALL
SELECT 
  'CONTENT COUNT',
  'short_videos',
  COUNT(*),
  COUNT(*) FILTER (WHERE published = true)
FROM public.short_videos
UNION ALL
SELECT 
  'CONTENT COUNT',
  'articles',
  COUNT(*),
  COUNT(*) FILTER (WHERE published = true)
FROM public.articles
ORDER BY table_name;

-- This shows how much content will be affected by the new features

-- ===== 8. Check Vault secrets (if accessible) =====
SELECT 
  'VAULT SECRETS' as check_type,
  name,
  created_at,
  updated_at
FROM vault.secrets
WHERE name IN ('rebuild_hmac_key')
ORDER BY name;

-- If this fails, Vault might not be accessible or secrets don't exist yet

-- ===== SUMMARY =====
-- Review all results above before proceeding with migrations.
-- Pay special attention to:
-- - Existing episode-images bucket (should NOT exist yet)
-- - Broad authenticated policies on other buckets
-- - RLS status on content tables
-- - Any existing HMAC infrastructure
