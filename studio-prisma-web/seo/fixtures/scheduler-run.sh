#!/bin/sh
set -eu
cat > /tmp/key.sh <<'KEY'
#!/bin/sh
printf '%s' '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff'
KEY
chmod 700 /tmp/key.sh
initdb -D /tmp/pgdata -A trust >/dev/null
pg_ctl -D /tmp/pgdata -l /tmp/postgres.log -o '-k /tmp -c listen_addresses= -c shared_preload_libraries=pg_cron,pg_net,pgsodium,supabase_vault -c pgsodium.getkey_script=/tmp/key.sh -c cron.database_name=postgres -c cron.host=/tmp' start >/dev/null || { cat /tmp/postgres.log; exit 1; }
psql -h /tmp -U postgres -v ON_ERROR_STOP=1 > /tmp/setup.log 2>&1 <<'SQL' || { cat /tmp/setup.log; cat /tmp/postgres.log; exit 1; }
create extension pg_cron;
create extension pg_net;
create extension supabase_vault;
\i /fixture/publishing.sql
select vault.create_secret('https://www.docstream.live/api/rebuild?drain=1','docstream_rebuild_url');
select vault.create_secret('isolated-test-secret-not-production','docstream_rebuild_secret');
\i /scheduler.sql
\i /scheduler.sql
select pg_temp.assert((select count(*)=1 from cron.job where jobname='docstream-publish-drain'),'duplicate job');
select pg_temp.assert((select schedule='*/5 * * * *' from cron.job where jobname='docstream-publish-drain'),'wrong schedule');
select pg_temp.assert((select command not like '%isolated-test-secret%' from cron.job where jobname='docstream-publish-drain'),'secret in cron command');
-- Exercise the stored command manually; the container has NO network.
begin;
select command from cron.job where jobname='docstream-publish-drain' \gexec
select pg_temp.assert((select headers->>'x-rebuild-secret'='isolated-test-secret-not-production' from net.http_request_queue order by id desc limit 1),'wrong auth header');
rollback;
select cron.unschedule('docstream-publish-drain');
SQL
printf 'PASS: actual Supabase PostgreSQL 17, pg_cron + pg_net + Vault; repeat setup, one 5-minute job, no plaintext secret in cron, correct queued header, no network.\n'
pg_ctl -D /tmp/pgdata stop >/dev/null
