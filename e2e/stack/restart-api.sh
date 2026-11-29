#!/usr/bin/env bash
# (Re)starts the API of the disposable stack with the settings up.sh saved. Nobody is provisioned: staff access comes from the trusted app_metadata.roles of a verified token,
# synchronized by the API on sign-in. No authorization is bypassed and no token is minted.
set -euo pipefail
STATE="${E2E_STATE_DIR:?E2E_STATE_DIR is not set}"
API_PORT="${E2E_API_PORT:-8086}"
[ -f "${STATE}/api.env" ] || { echo "no ${STATE}/api.env: run up.sh first"; exit 1; }
if [ -f "${STATE}/api.pid" ]; then pkill -P "$(cat "${STATE}/api.pid")" 2>/dev/null || true; kill "$(cat "${STATE}/api.pid")" 2>/dev/null || true; sleep 2; fi
# shellcheck disable=SC1090
source "${STATE}/api.env"
nohup java -jar "${JAR}" >> "${STATE}/api.log" 2>&1 &
echo $! > "${STATE}/api.pid"
for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${API_PORT}/actuator/health/readiness")" = 200 ] && break; sleep 2; done
curl -fs "http://127.0.0.1:${API_PORT}/actuator/health/readiness" >/dev/null || { echo "the API did not become ready; see ${STATE}/api.log"; exit 1; }
echo "API ready on :${API_PORT}"
