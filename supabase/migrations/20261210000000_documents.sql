-- PDF library: table + public storage bucket (approval required before running)
-- Admin panel uploads PDFs into the `documents` bucket and stores metadata here.
-- Public pages read only published rows. Writes stay with admins (public.is_admin()).

BEGIN;

CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  description text,
  category text,
  file_path text NOT NULL,
  file_url text NOT NULL,
  file_name text,
  file_size bigint CHECK (file_size IS NULL OR file_size > 0),
  page_count integer CHECK (page_count IS NULL OR page_count > 0),
  published boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS documents_public_order
  ON public.documents (published, sort_order, created_at DESC);

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.documents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.documents TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.documents TO authenticated;
GRANT ALL ON public.documents TO service_role;

CREATE OR REPLACE FUNCTION public.documents_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS documents_touch ON public.documents;
CREATE TRIGGER documents_touch
  BEFORE UPDATE ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.documents_touch_updated_at();

-- Public read: published rows only.
DROP POLICY IF EXISTS documents_public_read ON public.documents;
CREATE POLICY documents_public_read ON public.documents
  FOR SELECT TO anon, authenticated
  USING (published);

-- Admins see drafts too.
DROP POLICY IF EXISTS documents_admin_read ON public.documents;
CREATE POLICY documents_admin_read ON public.documents
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS documents_admin_insert ON public.documents;
CREATE POLICY documents_admin_insert ON public.documents
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS documents_admin_update ON public.documents;
CREATE POLICY documents_admin_update ON public.documents
  FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS documents_admin_delete ON public.documents;
CREATE POLICY documents_admin_delete ON public.documents
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Storage: one public bucket, PDF only, 30 MB per file.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('documents', 'documents', true, 31457280, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS documents_public_read ON storage.objects;
CREATE POLICY documents_public_read ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'documents');

DROP POLICY IF EXISTS documents_admin_insert ON storage.objects;
CREATE POLICY documents_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND public.is_admin());

DROP POLICY IF EXISTS documents_admin_update ON storage.objects;
CREATE POLICY documents_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'documents' AND public.is_admin())
  WITH CHECK (bucket_id = 'documents' AND public.is_admin());

DROP POLICY IF EXISTS documents_admin_delete ON storage.objects;
CREATE POLICY documents_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'documents' AND public.is_admin());

COMMIT;
