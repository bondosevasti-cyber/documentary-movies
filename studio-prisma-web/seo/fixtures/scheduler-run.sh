#!/bin/sh
# The old superuser-only fixture masked hosted pg_net grant behavior.
# Use the replacement host runner, which creates a genuine non-superuser role.
set -eu
if [ -f /fixture/hmac-start.sh ]; then
 printf '%s\n' 'This legacy container entrypoint is retired. Run npm --prefix studio-prisma-web run publishing:test:hmac on the host.' >&2
 exit 1
fi
exec sh "$(dirname -- "$0")/hmac-run.sh"
