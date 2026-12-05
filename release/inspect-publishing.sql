-- Read-only. Run as postgres in Supabase SQL editor, before and after release.
begin read only;
select c.relname,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('movies','short_videos','articles','series','episodes','rebuild_queue');
select table_name,column_name,data_type from information_schema.columns
where table_schema='public' and table_name='movies' and column_name in ('content_type','seasons');
select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies
where schemaname='public' and tablename='rebuild_queue';
select grantee,privilege_type from information_schema.role_table_grants
where table_schema='public' and table_name='rebuild_queue';
select n.nspname,p.proname,p.prosecdef,p.proconfig,p.proacl
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where (n.nspname='public' and p.proname like 'docstream_%')
   or (n.nspname='supabase_functions' and p.proname='http_request');
select event_object_table,trigger_name,event_manipulation,action_statement
from information_schema.triggers where trigger_schema='public'
and event_object_table in ('movies','short_videos','articles');
select extname,extversion from pg_extension where extname in ('pg_cron','pg_net','supabase_vault');
select role_name,table_name,
  case when to_regclass(table_name) is not null then has_table_privilege(role_name,to_regclass(table_name),'select') end as can_select
from (values ('anon'),('authenticated')) roles(role_name)
cross join (values ('vault.secrets'),('vault.decrypted_secrets'),('net.http_request_queue')) tables(table_name);
commit;
-- AFTER migration only (read-only):
-- select id,pending,revision,published_revision,claimed_revision,lease_until,last_trigger_at,last_result,last_event from public.rebuild_queue;
-- select jobid,jobname,schedule,active from cron.job where jobname='docstream-publish-drain';
-- select status_code,timed_out,error_msg,created from net._http_response order by created desc limit 12;
