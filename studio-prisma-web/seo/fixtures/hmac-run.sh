#!/bin/sh
# Host runner; uses only an existing image. No downloads, network or production.
set -eu
repo=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
name=docstream-hmac-security-$$
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT HUP INT TERM
docker run -d --name "$name" --network none --user postgres --tmpfs /tmp:rw,exec,mode=1777 \
 --mount "type=bind,source=$repo/studio-prisma-web/seo/fixtures,target=/fixture,readonly" \
 --mount "type=bind,source=$repo/supabase/migrations/20261205000000_durable_publishing.sql,target=/migration.sql,readonly" \
 --mount "type=bind,source=$repo/supabase/migrations/20261205010000_rebuild_hmac.sql,target=/hmac.sql,readonly" \
 --mount "type=bind,source=$repo/studio-prisma-web/seo/scheduler-setup.sql,target=/scheduler.sql,readonly" \
 --mount "type=bind,source=$repo/studio-prisma-web/seo/webhooks-setup.sql,target=/webhooks.sql,readonly" \
 --entrypoint sh public.ecr.aws/supabase/postgres:17.12.0.002 \
 -c 'sh /fixture/hmac-start.sh && exec sleep infinity' >/dev/null
attempt=0
until docker exec "$name" test -f /tmp/hmac-ready 2>/dev/null; do
 attempt=$((attempt+1))
 if [ "$attempt" -gt 30 ] || [ "$(docker inspect --format '{{.State.Running}}' "$name")" != true ]; then docker logs "$name"; exit 1; fi
 sleep 1
done
HMAC_TEST_CONTAINER="$name" node "$repo/studio-prisma-web/seo/test-hmac-db.mjs"
