-- ROLLBACK script for episode artwork storage
-- WARNING: This removes policies but does NOT delete uploaded files
-- Files remain in storage and can be accessed via their direct URLs
-- Use this only if you need to undo the migration due to issues

BEGIN;

-- Remove all episode artwork policies
DROP POLICY IF EXISTS episode_artwork_public_read ON storage.objects;
DROP POLICY IF EXISTS episode_artwork_delete ON storage.objects;
DROP POLICY IF EXISTS episode_artwork_update ON storage.objects;
DROP POLICY IF EXISTS episode_artwork_upload ON storage.objects;
DROP POLICY IF EXISTS episode_artwork_isolation ON storage.objects;

-- Note: We do NOT delete the bucket or files automatically
-- To fully rollback, you must manually delete the bucket in Supabase Dashboard:
-- Storage > episode-images > Settings > Delete bucket
-- This requires confirmation and will permanently delete all uploaded files

-- After rollback, verify policies are removed:
-- SELECT policyname FROM pg_policies 
-- WHERE tablename = 'objects' AND policyname LIKE 'episode_artwork%';
-- Expected: 0 rows

COMMIT;

-- ===== POST-ROLLBACK CLEANUP =====
-- If you want to completely remove the bucket and all files:
-- 1. Go to Supabase Dashboard > Storage
-- 2. Click on episode-images bucket
-- 3. Settings > Delete bucket
-- 4. Confirm deletion
-- 
-- WARNING: This permanently deletes all uploaded episode images
-- Make sure to backup any files you want to keep before deleting
