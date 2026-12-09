#!/usr/bin/env bash
# (Re)starts the API of the disposable stack with the settings up.sh saved. Nobody is provisioned: staff access comes from the trusted app_metadata.roles of a verified token,
# synchronized by the API on sign-in. No authorization is bypassed and no token is minted.
set -euo pipefail
STATE="${E2E_STATE_DIR:?E2E_STATE_DIR is not set}"
API_PORT="${E2E_API_PORT:-8086}"
[ -f "${STATE}/api.env" ] || { echo "no ${STATE}/api.env: run up.sh first"; exit 1; }
if [ -f "${STATE}/api.pid" ]; then
  OLD="$(cat "${STATE}/api.pid")"; kill "${OLD}" 2>/dev/null || true
  for i in $(seq 1 30); do kill -0 "${OLD}" 2>/dev/null || break; sleep 1; done   # its port is free once the JVM has exited
  kill -9 "${OLD}" 2>/dev/null || true
fi
# shellcheck disable=SC1090
source "${STATE}/api.env"
# A stack VARIANT (testing/run.mjs: real SMTP, staff second factor, Stripe against the local fake) adds its settings here; removing the file and restarting returns to the base stack.
# shellcheck disable=SC1091
[ -f "${STATE}/api.override.env" ] && source "${STATE}/api.override.env"
nohup java -jar "${JAR}" >> "${STATE}/api.log" 2>&1 &
echo $! > "${STATE}/api.pid"
for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${API_PORT}/actuator/health/readiness")" = 200 ] && break; sleep 2; done
curl -fs "http://127.0.0.1:${API_PORT}/actuator/health/readiness" >/dev/null || { echo "the API did not become ready; see ${STATE}/api.log"; exit 1; }
echo "API ready on :${API_PORT}"
