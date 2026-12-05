\set ON_ERROR_STOP on
CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;CREATE SCHEMA storage;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT current_user::text$$;
GRANT USAGE ON SCHEMA auth,storage TO public;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(bucket_id text,name text);
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$SELECT (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT ALL ON storage.objects TO authenticated,anon;
CREATE POLICY legacy_storage ON storage.objects FOR ALL TO public USING(auth.role()='authenticated') WITH CHECK(auth.role()='authenticated');
CREATE POLICY legacy_storage_read ON storage.objects FOR SELECT TO public USING(true);
CREATE TABLE movies(id int PRIMARY KEY,title text,seasons jsonb DEFAULT '[]');
CREATE TABLE short_videos(id int PRIMARY KEY,title text);
CREATE TABLE articles(id int PRIMARY KEY,title text,is_published boolean);
GRANT ALL ON movies,short_videos,articles TO anon,authenticated;
CREATE POLICY legacy_movies ON movies FOR ALL TO public USING(auth.role()='authenticated') WITH CHECK(auth.role()='authenticated');
CREATE POLICY legacy_videos ON short_videos FOR ALL TO public USING(auth.role()='authenticated') WITH CHECK(auth.role()='authenticated');
CREATE POLICY legacy_articles ON articles FOR ALL TO authenticated USING(true) WITH CHECK(true);
CREATE POLICY read_movies ON movies FOR SELECT TO public USING(true);
CREATE POLICY read_videos ON short_videos FOR SELECT TO public USING(true);
CREATE POLICY read_articles ON articles FOR SELECT TO public USING(true);
INSERT INTO movies VALUES(1,'Preserved movie','[{"number":1}]');
INSERT INTO articles VALUES(1,'Preserved article',true);
\i /storage.sql
\i /admin.sql
\i /admin.sql
INSERT INTO auth.users VALUES('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
INSERT INTO admin_users(user_id,email) VALUES('11111111-1111-4111-8111-111111111111','isolated@example.invalid');
SET ROLE authenticated;
SET request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
DO $$DECLARE t text; n int;BEGIN
 IF public.is_admin() THEN RAISE EXCEPTION 'Non-admin misidentified';END IF;
 PERFORM * FROM public.admin_users; -- no recursion
 FOREACH t IN ARRAY ARRAY['movies','short_videos','articles'] LOOP
  BEGIN EXECUTE format('INSERT INTO public.%I(id,title) VALUES(99,''forbidden'')',t);RAISE EXCEPTION 'NONADMIN INSERT BYPASS %',t; EXCEPTION WHEN insufficient_privilege THEN NULL;END;
  EXECUTE format('UPDATE public.%I SET title=''forbidden''',t);GET DIAGNOSTICS n=ROW_COUNT;IF n<>0 THEN RAISE EXCEPTION 'UPDATE BYPASS';END IF;
  EXECUTE format('DELETE FROM public.%I',t);GET DIAGNOSTICS n=ROW_COUNT;IF n<>0 THEN RAISE EXCEPTION 'DELETE BYPASS';END IF;
 END LOOP;
 BEGIN INSERT INTO storage.objects VALUES('episode-images','22222222-2222-4222-8222-222222222222/test.webp');RAISE EXCEPTION 'STORAGE BYPASS';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN INSERT INTO storage.objects VALUES('movie-images','test.webp');RAISE EXCEPTION 'LEGACY ART BYPASS';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN INSERT INTO admin_users(user_id,email) VALUES(auth.uid(),'escalate@example.invalid');RAISE EXCEPTION 'SELF ESCALATION';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END$$;
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
DO $$BEGIN IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin denied';END IF;PERFORM * FROM admin_users;END$$;
INSERT INTO movies(id,title) VALUES(2,'Allowed');UPDATE movies SET title='Allowed update' WHERE id=2;DELETE FROM movies WHERE id=2;
INSERT INTO storage.objects VALUES('episode-images','11111111-1111-4111-8111-111111111111/test.webp');
INSERT INTO storage.objects VALUES('movie-images','allowed.webp');
DO $$BEGIN
 BEGIN INSERT INTO storage.objects VALUES('episode-images','22222222-2222-4222-8222-222222222222/cross.webp');RAISE EXCEPTION 'CROSS OWNER BYPASS';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END$$;
RESET ROLE;
SET ROLE anon;
SELECT * FROM movies;SELECT * FROM articles;
DO $$BEGIN
 BEGIN INSERT INTO movies(id,title) VALUES(3,'Anon');RAISE EXCEPTION 'ANON BYPASS';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END$$;
RESET ROLE;
SELECT 'PASS: actual schema, repeat migration, recursive-policy regression, legacy permissive bypass denial, admin success, self-escalation denial, owner isolation, public reads';
