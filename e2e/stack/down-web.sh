#!/usr/bin/env bash
# Stops ONLY the web server up.sh started (its recorded process tree), leaving the API, the database and object storage running: used when a stack variant serves another build.
set -uo pipefail
STATE="${E2E_STATE_DIR:-${TMPDIR:-/tmp}/ana-e2e}"
[ -f "${STATE}/web.pid" ] || exit 0
tree() { local p="$1"; for c in $(pgrep -P "${p}" 2>/dev/null); do tree "${c}"; done; echo "${p}"; }
PIDS="$(tree "$(cat "${STATE}/web.pid")")"
kill ${PIDS} 2>/dev/null
for i in $(seq 1 20); do ALIVE=""; for p in ${PIDS}; do kill -0 "${p}" 2>/dev/null && ALIVE="${ALIVE} ${p}"; done; [ -z "${ALIVE}" ] && break; sleep 0.5; done
[ -n "${ALIVE:-}" ] && kill -9 ${ALIVE} 2>/dev/null
rm -f "${STATE}/web.pid"
echo "web server stopped"
