#!/usr/bin/env bash
# Stops and removes what up.sh created, and ONLY that: the process trees whose ids up.sh recorded and the two named test containers.
# A port that is still busy afterwards belongs to something this stack did not start: it is reported and left alone (nothing is killed by port).
# Identities created in the test project are removed by the runner (e2e/run-all.mjs) with the server-side key, and only those created during that run.
set -uo pipefail
STATE="${E2E_STATE_DIR:-${TMPDIR:-/tmp}/ana-e2e}"
tree() { local p="$1"; for c in $(pgrep -P "${p}" 2>/dev/null); do tree "${c}"; done; echo "${p}"; }
for f in web api; do
  [ -f "${STATE}/${f}.pid" ] || continue
  PID="$(cat "${STATE}/${f}.pid")"
  if kill -0 "${PID}" 2>/dev/null; then
    PIDS="$(tree "${PID}")"
    kill ${PIDS} 2>/dev/null
    for i in $(seq 1 20); do ALIVE=""; for p in ${PIDS}; do kill -0 "${p}" 2>/dev/null && ALIVE="${ALIVE} ${p}"; done; [ -z "${ALIVE}" ] && break; sleep 0.5; done
    [ -n "${ALIVE:-}" ] && kill -9 ${ALIVE} 2>/dev/null
  fi
  rm -f "${STATE}/${f}.pid"
done
docker rm -f ana-e2e-pg ana-e2e-minio >/dev/null 2>&1
busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
for p in ${API_PORT:-8086} ${WEB_PORT:-3106}; do busy "${p}" && echo "note: port ${p} is still in use by a process this stack did not start; it was left alone"; done
echo "stopped; test containers removed"
