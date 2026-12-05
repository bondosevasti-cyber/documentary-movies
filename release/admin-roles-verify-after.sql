BEGIN READ ONLY;
SELECT tablename,rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename IN('movies','short_videos','articles','admin_users');
SELECT tablename,policyname,permissive,roles,cmd FROM pg_policies WHERE (schemaname='public' AND policyname LIKE 'docstream_admin_%') OR(schemaname='storage' AND policyname LIKE 'docstream_storage_admin_%');
SELECT count(*) AS admins FROM public.admin_users;
SELECT pg_get_userbyid(proowner) AS owner,prosecdef,proconfig FROM pg_proc WHERE oid='public.is_admin()'::regprocedure;
SELECT has_table_privilege('authenticated','public.admin_users','INSERT') AS client_can_grant_admin;
-- is_admin() must additionally be verified using the actual application JWT.
COMMIT;
