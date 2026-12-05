#!/bin/sh
set -eu
repo=$(pwd)
name=docstream-search-path-$$
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT HUP INT TERM
docker run --rm --name "$name" --network none --user postgres --tmpfs /tmp:rw,exec,mode=1777 --mount "type=bind,source=$repo/release/final-production/hardening/search-path-test.sql,target=/test.sql,readonly" --mount "type=bind,source=$repo/supabase/migrations/20261205165654_harden_legacy_function_search_paths.sql,target=/migration.sql,readonly" --entrypoint sh postgres:15 -c 'initdb -D /tmp/pgdata -A trust >/dev/null; pg_ctl -D /tmp/pgdata -l /tmp/pg.log -o "-k /tmp -c listen_addresses=" start >/dev/null; psql -h /tmp -U postgres -f /test.sql'
