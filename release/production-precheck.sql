-- Read-only, actual schema. No nonexistent migration-history/publication fields.
BEGIN READ ONLY;
SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('movies','short_videos','articles','admin_users') ORDER BY table_name,ordinal_position;
SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies WHERE (schemaname='public' AND tablename IN ('movies','short_videos','articles','admin_users')) OR(schemaname='storage' AND tablename='objects');
SELECT id,public,file_size_limit,allowed_mime_types FROM storage.buckets;
SELECT to_regclass('supabase_migrations.schema_migrations') AS migration_history,to_regclass('docstream_private.rebuild_nonces') AS nonces,to_regprocedure('public.docstream_claim_signed_rebuild(text,bigint,uuid)') AS signed_claim;
SELECT 'movies' AS content,count(*) FROM movies UNION ALL SELECT 'short_videos',count(*) FROM short_videos UNION ALL SELECT 'articles',count(*) FROM articles;
SELECT name FROM vault.secrets WHERE name IN ('docstream_rebuild_secret','docstream_rebuild_url');
COMMIT;
