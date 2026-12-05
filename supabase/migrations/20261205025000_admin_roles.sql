-- Admin authorization. Apply after Storage, in the SAME transaction as the
-- verified first-admin grant to avoid locking out the existing administrator.
BEGIN;
CREATE TABLE IF NOT EXISTS public.admin_users (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 email text NOT NULL UNIQUE,
 granted_at timestamptz NOT NULL DEFAULT now(),
 granted_by uuid REFERENCES auth.users(id), notes text
);
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
-- Role management is an owner-side operation, never a client write API.
REVOKE ALL ON public.admin_users FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.admin_users TO authenticated;
GRANT ALL ON public.admin_users TO service_role;
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT EXISTS(SELECT 1 FROM public.admin_users WHERE user_id=auth.uid());
$$;
ALTER FUNCTION public.is_admin() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon,authenticated,service_role;
DROP POLICY IF EXISTS admin_users_read ON public.admin_users;
DROP POLICY IF EXISTS admin_users_write ON public.admin_users;
CREATE POLICY admin_users_read ON public.admin_users FOR SELECT TO authenticated
 USING(user_id=auth.uid() OR public.is_admin());

-- Preserve existing public SELECT semantics. There is no movies/short_videos
-- published column. Write-only RESTRICTIVE guards AND with every legacy grant.
DO $$ DECLARE t text; op text; policy_name text; BEGIN
 FOREACH t IN ARRAY ARRAY['movies','short_videos','articles'] LOOP
  IF to_regclass('public.'||t) IS NULL THEN RAISE EXCEPTION 'Missing expected content table: %',t;END IF;
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  FOREACH op IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
   policy_name:='docstream_admin_'||lower(op)||'_boundary';
   EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',policy_name,t);
   EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR %s TO anon,authenticated %s',policy_name,t,op,
    CASE op WHEN 'INSERT' THEN 'WITH CHECK(public.is_admin())' WHEN 'UPDATE' THEN 'USING(public.is_admin()) WITH CHECK(public.is_admin())' ELSE 'USING(public.is_admin())' END);
  END LOOP;
  -- Explicit positive write grant; existing public-read policies remain intact.
  FOREACH op IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
   policy_name:='docstream_admin_'||lower(op);
   EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',policy_name,t);
   EXECUTE format('CREATE POLICY %I ON public.%I FOR %s TO authenticated %s',policy_name,t,op,
    CASE op WHEN 'INSERT' THEN 'WITH CHECK(public.is_admin())' WHEN 'UPDATE' THEN 'USING(public.is_admin()) WITH CHECK(public.is_admin())' ELSE 'USING(public.is_admin())' END);
  END LOOP;
 END LOOP;
END $$;
-- Protect both existing content artwork and the new episode bucket without
-- changing other buckets or public reads. New episode paths must be owner-scoped.
DO $$ DECLARE op text; n text; predicate text := $p$(bucket_id NOT IN ('movie-images','episode-images') OR (public.is_admin() AND (bucket_id<>'episode-images' OR (storage.foldername(name))[1]=auth.uid()::text)))$p$;BEGIN
 FOREACH op IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
  n:='docstream_storage_admin_'||lower(op)||'_boundary';
  EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects',n);
  EXECUTE format('CREATE POLICY %I ON storage.objects AS RESTRICTIVE FOR %s TO anon,authenticated %s',n,op,
   CASE op WHEN 'INSERT' THEN 'WITH CHECK('||predicate||')' WHEN 'UPDATE' THEN 'USING('||predicate||') WITH CHECK('||predicate||')' ELSE 'USING('||predicate||')' END);
 END LOOP;
END $$;
COMMIT;
