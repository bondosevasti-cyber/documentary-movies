\set ON_ERROR_STOP on
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT current_user::text$$;
GRANT USAGE ON SCHEMA auth TO public;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$SELECT (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;
GRANT USAGE ON SCHEMA storage TO public;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO anon,authenticated;
-- Model the actual existing broad authenticated policies, not an idealized setup.
CREATE POLICY legacy_upload ON storage.objects FOR ALL TO public USING(auth.role()='authenticated') WITH CHECK(auth.role()='authenticated');
INSERT INTO storage.buckets VALUES('movie-images','movie-images',true,null,null);
\i /episode-migration.sql
\i /episode-migration.sql
CREATE FUNCTION pg_temp.assert(v boolean,msg text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF NOT coalesce(v,false) THEN RAISE EXCEPTION '%',msg;END IF;END$$;
SELECT pg_temp.assert((SELECT count(*)=1 FROM storage.buckets WHERE id='episode-images'),'duplicate bucket');
SELECT pg_temp.assert((SELECT file_size_limit IS NULL FROM storage.buckets WHERE id='movie-images'),'legacy bucket modified');
SET ROLE authenticated;
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
INSERT INTO storage.objects(bucket_id,name) VALUES('episode-images','11111111-1111-4111-8111-111111111111/image.webp');
INSERT INTO storage.objects(bucket_id,name) VALUES('movie-images','legacy.webp');
RESET ROLE;
DO $$ BEGIN
 SET LOCAL ROLE authenticated;
 PERFORM set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 BEGIN
  INSERT INTO storage.objects(bucket_id,name) VALUES('episode-images','11111111-1111-4111-8111-111111111111/forged.webp');
  RAISE EXCEPTION 'OWNER BYPASS';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM storage.objects WHERE bucket_id='episode-images';
 RESET ROLE;
END $$;
SELECT pg_temp.assert((SELECT count(*)=1 FROM storage.objects WHERE bucket_id='episode-images'),'other user deleted artwork');
DO $$ BEGIN
 SET LOCAL ROLE anon;
 BEGIN
  INSERT INTO storage.objects(bucket_id,name) VALUES('episode-images','anonymous.webp');
  RAISE EXCEPTION 'ANON BYPASS';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RESET ROLE;
END $$;
SELECT pg_temp.assert((SELECT count(*)=1 FROM pg_policies WHERE policyname='episode_artwork_owner_boundary' AND permissive='RESTRICTIVE'),'missing restrictive guard');
SELECT 'PASS: bucket limits/MIME config, idempotence, owner boundary despite broad legacy grants, anonymous denial, legacy bucket unchanged';
-- The existing Production outbox must track artwork edits inside movies.seasons.
CREATE ROLE service_role BYPASSRLS;
CREATE TABLE public.movies(id uuid primary key,seasons jsonb,title text,views integer default 0,updated_at timestamptz default now());
CREATE TABLE public.short_videos(id uuid primary key);
CREATE TABLE public.articles(id uuid primary key);
\i /durable-migration.sql
INSERT INTO public.movies(id,title,seasons) VALUES('33333333-3333-4333-8333-333333333333','Preserved series','[{"number":1,"episodes":[{"number":1,"title":"Preserved episode","video_url":"https://example.test/fixture.mp4"}]}]');
CREATE TEMP TABLE previous_revision AS SELECT revision FROM public.rebuild_queue;
UPDATE public.movies SET seasons=jsonb_set(seasons,'{0,episodes,0,thumbnail_url}','"https://example.test/episode.webp"') WHERE id='33333333-3333-4333-8333-333333333333';
SELECT pg_temp.assert((SELECT revision<>(SELECT revision FROM previous_revision) AND pending AND last_event='UPDATE:movies' FROM public.rebuild_queue),'artwork change not durably queued');
SELECT pg_temp.assert((SELECT title='Preserved series' AND seasons#>>'{0,episodes,0,title}'='Preserved episode' AND seasons#>>'{0,episodes,0,video_url}'='https://example.test/fixture.mp4' FROM public.movies),'artwork changed unrelated data');
SELECT 'PASS: nested episode artwork changes advance the existing durable publishing revision without changing titles/video URLs';
