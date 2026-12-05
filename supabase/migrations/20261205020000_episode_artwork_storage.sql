-- DRAFT ONLY. Separate Production approval required. No content rows are changed.
-- Uses existing Supabase Storage, with a separate bucket to avoid changing legacy uploads.
BEGIN;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('episode-images','episode-images',true,5242880,ARRAY['image/jpeg','image/png','image/webp'])
 ON CONFLICT(id) DO NOTHING;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='episode-images' AND public AND file_size_limit=5242880
  AND allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp']) THEN
  RAISE EXCEPTION 'Existing episode-images bucket differs; review before proceeding';
 END IF;
END $$;
-- Existing permissive policies are ORed. This conditional RESTRICTIVE policy
-- protects the NEW bucket even if older authenticated-upload policies are broad.
DROP POLICY IF EXISTS episode_artwork_owner_boundary ON storage.objects;
CREATE POLICY episode_artwork_owner_boundary ON storage.objects AS RESTRICTIVE FOR ALL TO public
 USING(bucket_id<>'episode-images' OR (auth.role()='authenticated' AND (storage.foldername(name))[1]=auth.uid()::text))
 WITH CHECK(bucket_id<>'episode-images' OR (auth.role()='authenticated' AND (storage.foldername(name))[1]=auth.uid()::text));
DROP POLICY IF EXISTS episode_artwork_owner_upload ON storage.objects;
CREATE POLICY episode_artwork_owner_upload ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id='episode-images' AND (storage.foldername(name))[1]=auth.uid()::text);
DROP POLICY IF EXISTS episode_artwork_owner_update ON storage.objects;
CREATE POLICY episode_artwork_owner_update ON storage.objects FOR UPDATE TO authenticated
 USING(bucket_id='episode-images' AND (storage.foldername(name))[1]=auth.uid()::text)
 WITH CHECK(bucket_id='episode-images' AND (storage.foldername(name))[1]=auth.uid()::text);
DROP POLICY IF EXISTS episode_artwork_owner_delete ON storage.objects;
CREATE POLICY episode_artwork_owner_delete ON storage.objects FOR DELETE TO authenticated
 USING(bucket_id='episode-images' AND (storage.foldername(name))[1]=auth.uid()::text);
-- Public delivery uses Storage's /object/public endpoint. No credential in image URLs.
COMMIT;
