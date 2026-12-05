#!/bin/sh
set -eu
initdb -D /tmp/pgdata -A trust >/dev/null
pg_ctl -D /tmp/pgdata -l /tmp/postgres.log -o '-k /tmp -c listen_addresses=' start >/dev/null
psql -h /tmp -U postgres -f /fixture/publishing.sql > /tmp/assertions.log 2>&1 || { cat /tmp/assertions.log; exit 1; }
for n in 1 2 3 4 5 6 7 8; do
  psql -h /tmp -U postgres -Atc "set role service_role; select public.docstream_claim_rebuild(null,3600)->>'reason'" > /tmp/claim-$n &
done
wait
count=$(cat /tmp/claim-* | grep -c '^claimed$')
test "$count" = 1
printf 'PASS: SQL migration, transactional outbox, permissions/RLS, episodes, rollback, lease recovery, live acknowledgement; 8 concurrent connections, exactly 1 claim.\n'
pg_ctl -D /tmp/pgdata stop >/dev/null
