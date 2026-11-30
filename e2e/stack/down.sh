#!/usr/bin/env bash
# Stops and removes what up.sh created (processes and the two containers). Identities created in the hosted test project are removed by the runner (e2e/run-all.mjs) with the
# server-side key, and only those created during that run.
set -uo pipefail
STATE="${E2E_STATE_DIR:-${TMPDIR:-/tmp}/ana-e2e}"
for f in web api; do
  if [ -f "${STATE}/${f}.pid" ]; then pkill -P "$(cat "${STATE}/${f}.pid")" 2>/dev/null; kill "$(cat "${STATE}/${f}.pid")" 2>/dev/null; fi
done
for p in ${API_PORT:-8086} ${WEB_PORT:-3106}; do ss -ltnp 2>/dev/null | grep ":${p} " | sed -E 's/.*pid=([0-9]+).*/\1/' | sort -u | xargs -r kill 2>/dev/null; done
docker rm -f ana-e2e-pg ana-e2e-minio >/dev/null 2>&1
echo "stopped; test containers removed"
