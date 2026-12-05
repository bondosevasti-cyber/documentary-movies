-- Read-only verification query: Run AFTER migration
-- This confirms the episode-images bucket and policies were created correctly

-- 1. Verify bucket configuration
SELECT 
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types,
  created_at
FROM storage.buckets
WHERE id = 'episode-images';

-- Expected result:
-- id: episode-images
-- name: episode-images
-- public: true
-- file_size_limit: 5242880 (5 MB)
-- allowed_mime_types: {image/jpeg, image/png, image/webp}

-- 2. Verify episode-images policies exist
SELECT 
  policyname,
  permissive,
  roles,
  cmd
FROM pg_policies
WHERE tablename = 'objects' 
  AND schemaname = 'storage'
  AND policyname LIKE 'episode_artwork%'
ORDER BY policyname;

-- Expected policies:
-- episode_artwork_delete       | permissive  | {authenticated} | DELETE
-- episode_artwork_isolation    | restrictive | {public}        | *
-- episode_artwork_public_read  | permissive  | {public}        | SELECT
-- episode_artwork_update       | permissive  | {authenticated} | UPDATE
-- episode_artwork_upload       | permissive  | {authenticated} | INSERT

-- 3. Check for any existing files (should be empty initially)
SELECT 
  name,
  bucket_id,
  owner,
  created_at,
  metadata->>'size' as size_bytes,
  metadata->>'mimetype' as mime_type
FROM storage.objects
WHERE bucket_id = 'episode-images'
ORDER BY created_at DESC
LIMIT 10;

-- Expected: 0 rows immediately after migration
-- After admin uploads, you should see files in format: {user_id}/{uuid}.webp

-- 4. Verify no other buckets were modified
SELECT 
  id,
  name,
  public,
  file_size_limit
FROM storage.buckets
WHERE id != 'episode-images'
ORDER BY created_at;

-- Expected: All existing buckets unchanged (compare with before migration)
