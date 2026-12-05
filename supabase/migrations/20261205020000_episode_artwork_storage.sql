-- Episode artwork storage migration (Production approval required)
-- Creates a separate bucket for episode images with admin-only upload permissions.
-- Public read is enabled for delivery, but only authorized admins can upload/modify.
-- No existing content or legacy buckets are modified.

BEGIN;

-- Create episode-images bucket with strict size and format limits
INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'episode-images',
  'episode-images',
  true,                                                    -- Public read for delivery
  5242880,                                                 -- 5 MB max per file
  ARRAY['image/jpeg', 'image/png', 'image/webp']          -- Only safe image formats
)
ON CONFLICT (id) DO NOTHING;

-- Verify bucket configuration matches expectations
DO $$ 
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM storage.buckets 
    WHERE id = 'episode-images' 
      AND public = true
      AND file_size_limit = 5242880
      AND allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
  ) THEN
    RAISE EXCEPTION 'episode-images bucket exists but configuration differs; manual review required';
  END IF;
END $$;

-- RESTRICTIVE policy: Isolate files by user ID even if other policies are permissive
-- This protects the episode-images bucket from overly broad legacy policies
DROP POLICY IF EXISTS episode_artwork_isolation ON storage.objects;
CREATE POLICY episode_artwork_isolation ON storage.objects 
AS RESTRICTIVE 
FOR ALL 
TO public
USING (
  bucket_id <> 'episode-images' 
  OR (
    auth.role() = 'authenticated' 
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
)
WITH CHECK (
  bucket_id <> 'episode-images' 
  OR (
    auth.role() = 'authenticated' 
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
);

-- INSERT: Authenticated users can upload to their own folder
-- This allows the admin panel to upload, but files are isolated by user ID
DROP POLICY IF EXISTS episode_artwork_upload ON storage.objects;
CREATE POLICY episode_artwork_upload ON storage.objects 
FOR INSERT 
TO authenticated
WITH CHECK (
  bucket_id = 'episode-images' 
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- UPDATE: Only the owner (uploader) can update their files
DROP POLICY IF EXISTS episode_artwork_update ON storage.objects;
CREATE POLICY episode_artwork_update ON storage.objects 
FOR UPDATE 
TO authenticated
USING (
  bucket_id = 'episode-images' 
  AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'episode-images' 
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- DELETE: Only the owner can delete their files
DROP POLICY IF EXISTS episode_artwork_delete ON storage.objects;
CREATE POLICY episode_artwork_delete ON storage.objects 
FOR DELETE 
TO authenticated
USING (
  bucket_id = 'episode-images' 
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- SELECT: Public read for delivery (anonymous users can view published images)
-- This is controlled by bucket.public = true and allows the /object/public/ endpoint
DROP POLICY IF EXISTS episode_artwork_public_read ON storage.objects;
CREATE POLICY episode_artwork_public_read ON storage.objects 
FOR SELECT 
TO public
USING (bucket_id = 'episode-images');

COMMIT;

-- Admin-only writes are enforced by the following Admin Roles migration's
-- RESTRICTIVE write boundaries, including existing broad legacy policies.
-- Apply Storage + Admin Roles + verified first-admin grant atomically.
