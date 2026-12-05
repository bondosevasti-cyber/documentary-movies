#!/bin/sh
set -eu
cat > /tmp/key.sh <<'KEY'
#!/bin/sh
printf '%s' '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff'
KEY
chmod 700 /tmp/key.sh
initdb -D /tmp/pgdata -U fixture_bootstrap -A trust >/dev/null
pg_ctl -D /tmp/pgdata -l /tmp/postgres.log -o '-k /tmp -c listen_addresses= -c shared_preload_libraries=pg_cron,pg_net,pgsodium,supabase_vault -c pgsodium.getkey_script=/tmp/key.sh -c cron.database_name=postgres -c cron.host=/tmp -c cron.launch_active_jobs=off' start >/dev/null
psql -h /tmp -U fixture_bootstrap -d postgres -v ON_ERROR_STOP=1 -q > /tmp/hmac-setup.log 2>&1 <<'SQL' || { cat /tmp/hmac-setup.log; exit 1; }
create role postgres login createrole createdb;
create role anon;
create role authenticated;
create role service_role bypassrls;
create role untrusted login;
create role supabase_admin superuser;
grant anon,authenticated,service_role,untrusted to postgres;
create schema extensions;
create extension pgcrypto with schema extensions;
create extension pg_cron with schema pg_catalog;
create extension pg_net with schema extensions;
create extension supabase_vault;
grant create on database postgres to postgres;
grant usage,create on schema public to postgres;
grant usage on schema extensions,cron to postgres;
grant all on all tables in schema cron to postgres;
grant all on all sequences in schema cron to postgres;
set role postgres;
create table public.movies(id integer primary key,title text,seasons jsonb default '[]',views integer default 0,updated_at timestamptz);
create table public.short_videos(id integer primary key,title text);
create table public.articles(id integer primary key,title text,is_published boolean);
\i /migration.sql
reset role;
select vault.create_secret('https://www.docstream.live/api/rebuild?drain=1','docstream_rebuild_url');
select vault.create_secret('isolated-hmac-fixture-secret-not-production-0123456789abcdef','docstream_rebuild_secret');
-- Reproduce HOSTED ownership: postgres cannot revoke supabase_admin PUBLIC grants.
alter schema net owner to supabase_admin;
alter table net.http_request_queue owner to supabase_admin;
alter table net._http_response owner to supabase_admin;
grant usage on schema net to public;
grant all on all tables in schema net to public;
grant all on all sequences in schema net to public;
alter schema vault owner to supabase_admin;
alter table vault.secrets owner to supabase_admin;
alter view vault.decrypted_secrets owner to supabase_admin;
revoke all on schema vault from public,anon,authenticated,untrusted;
revoke all on vault.secrets,vault.decrypted_secrets from public,anon,authenticated,untrusted;
grant usage on schema vault to postgres with grant option;
grant select on vault.secrets,vault.decrypted_secrets to postgres with grant option;
grant execute on all functions in schema vault to postgres;
set role postgres;
\i /hmac.sql
\i /hmac.sql
\i /scheduler.sql
\i /scheduler.sql
\i /webhooks.sql
\i /webhooks.sql
SQL
touch /tmp/hmac-ready
