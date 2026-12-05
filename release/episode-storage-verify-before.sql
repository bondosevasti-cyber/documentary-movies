-- Read-only verification query: Run BEFORE migration
-- This checks the current state of storage buckets and policies
-- Expected: episode-images bucket should NOT exist yet

-- Check if episode-images bucket already exists
SELECT 
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types,
  created_at
FROM storage.buckets
WHERE id = 'episode-images';

-- Expected result: 0 rows (bucket does not exist yet)
-- If the bucket already exists, review its configuration before proceeding

-- Check existing storage policies that might affect episode-images
SELECT 
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE tablename = 'objects' 
  AND schemaname = 'storage'
ORDER BY policyname;

-- This shows all existing storage policies
-- Review to ensure no overly broad policies exist that might conflict
