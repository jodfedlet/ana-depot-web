#!/usr/bin/env bash
# Starts the DISPOSABLE parts of the E2E environment (docs/e2e.md). Authentication is the HOSTED Supabase test project named in the environment: no Supabase CLI and
# no Supabase container is needed or started. What this creates, all on loopback and removed by down.sh:
#   PostgreSQL (new container)  = the isolated test-data environment: ALL business data lives here, never in the hosted project
#   MinIO (new container)       = stands in for object storage
#   the API (the built jar)     = verifies tokens issued by the hosted project; its customer e-mails are captured as files (mail mode "log")
#   the web app (production build served locally), built with the hosted project's URL and PUBLISHABLE key
# Required: Docker, Java 25 (JAVA_HOME), Node 24, the API jar (./mvnw -DskipTests package). Hosted configuration comes from the environment (node e2e/preflight.mjs says what is missing):
#   SUPABASE_URL + SUPABASE_PUBLIC_KEY (or the VITE_* names the web app uses; also read from .env.local), E2E_HOSTED_SUPABASE_PROJECT, E2E_SUPABASE_DEDICATED_TEST_PROJECT=yes,
#   STAFF_EMAIL + STAFF_PASSWORD (a dedicated staff identity of that project: the API's first administrator).
# Without the staff identity the API starts with no administrator and only the public-surface suites can run. Writes $E2E_STATE_DIR/env.sh.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_DIR="$(cd "${HERE}/../.." && pwd)"
API_DIR="${API_DIR:-$(cd "${WEB_DIR}/../ana-depot-api" && pwd)}"
STATE="${E2E_STATE_DIR:-${TMPDIR:-/tmp}/ana-e2e}"
PG_PORT="${PG_PORT:-55432}"; MINIO_PORT="${MINIO_PORT:-59000}"; API_PORT="${API_PORT:-8086}"; WEB_PORT="${WEB_PORT:-3106}"
mkdir -p "${STATE}/mail"

# --- hosted configuration: explicit variables first, then the web app's own .env.local (same names the application uses). Nothing is hardcoded.
dotenv() { [ -f "${WEB_DIR}/.env.local" ] && sed -n "s/^$1=//p" "${WEB_DIR}/.env.local" | head -1 | sed -e 's/^["'\'']//' -e 's/["'\'']$//' || true; }
SB_URL="${SUPABASE_URL:-${VITE_SUPABASE_URL:-$(dotenv VITE_SUPABASE_URL)}}"
SB_KEY="${SUPABASE_PUBLIC_KEY:-${VITE_SUPABASE_PUBLISHABLE_KEY:-$(dotenv VITE_SUPABASE_PUBLISHABLE_KEY)}}"
[ -n "${SB_URL}" ] && [ -n "${SB_KEY}" ] || { echo "SUPABASE_URL / SUPABASE_PUBLIC_KEY are not set and not in .env.local: the hosted project must be named (nothing is assumed)"; exit 2; }
case "${SB_KEY}" in sb_secret_*|*service_role*) echo "SUPABASE_PUBLIC_KEY holds a SECRET key: refusing (only the publishable key may reach the application)"; exit 2;; esac
REF="$(printf '%s' "${SB_URL}" | sed -n 's#^https://\([a-z0-9]*\)\.supabase\.\(co\|in\)/*$#\1#p')"
# The confirmation is needed only when this script will SIGN IN an identity of the hosted project (the staff account). A surface-only stack (no STAFF_EMAIL) merely builds the web
# app with the project's URL and publishable key: nothing is written to the hosted project, so nothing needs declaring.
if [ -n "${REF}" ] && [ -n "${STAFF_EMAIL:-}" ]; then
  [ "${E2E_HOSTED_SUPABASE_PROJECT:-}" = "${REF}" ] && [ "${E2E_SUPABASE_DEDICATED_TEST_PROJECT:-}" = "yes" ] || {
    echo "The configured Supabase project is the hosted project '${REF}'. It is used by the suites only when you name it (E2E_HOSTED_SUPABASE_PROJECT=${REF}) AND declare it a"
    echo "dedicated TEST project (E2E_SUPABASE_DEDICATED_TEST_PROJECT=yes). If it also serves real customers, provide a dedicated test project instead: nothing was started."; exit 2; }
fi
busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }   # portable (Linux and macOS): something accepts connections on that port
for p in "${PG_PORT}" "${MINIO_PORT}" "${API_PORT}" "${WEB_PORT}"; do busy "${p}" && { echo "port ${p} is already in use"; exit 1; }; done
JAR="$(ls "${API_DIR}"/target/ana-depot-api-*.jar 2>/dev/null | grep -v original | head -1)"
[ -n "${JAR}" ] || { echo "API jar not found: run ./mvnw -DskipTests package in ${API_DIR}"; exit 1; }

PG_PASSWORD="e2e-only-$(head -c6 /dev/urandom | od -An -tx1 | tr -d ' \n')"
WEBHOOK_SECRET="e2e-webhook-secret-$(head -c16 /dev/urandom | od -An -tx1 | tr -d ' \n')"

# --- the dedicated staff identity of the hosted project: nobody is provisioned by the API. Its access comes from the TRUSTED app_metadata.roles of its own token, which the API synchronizes
# on sign-in. Signing in with its own credentials (no privileged key) and reading the token's role list only CHECKS that the identity is set up that way.
if [ -n "${STAFF_EMAIL:-}" ] && [ -n "${STAFF_PASSWORD:-}" ]; then
  STAFF_ROLES="$(curl -fs -m 20 -X POST "${SB_URL%/}/auth/v1/token?grant_type=password" -H "apikey: ${SB_KEY}" -H 'Content-Type: application/json' \
    -d "$(python3 -c 'import json,os; print(json.dumps({"email":os.environ["STAFF_EMAIL"],"password":os.environ["STAFF_PASSWORD"]}))')" \
    | python3 -c 'import sys,json,base64; t=json.load(sys.stdin)["access_token"].split(".")[1]; t+="="*(-len(t)%4); print(",".join(json.loads(base64.urlsafe_b64decode(t)).get("app_metadata",{}).get("roles",[])))')" \
    || { echo "the dedicated staff identity could not sign in to the hosted project (check STAFF_EMAIL / STAFF_PASSWORD, and that the account is confirmed)"; exit 2; }
  [ -n "${STAFF_ROLES}" ] || { echo "the dedicated staff identity has no app_metadata.roles (set it to [\"admin\"] in the project's Authentication > Users): the API would not treat it as staff"; exit 2; }
else
  echo "STAFF_EMAIL / STAFF_PASSWORD are not set: no signed-in staff identity is available; only the public-surface suites can run."
fi

echo "== PostgreSQL (isolated test data)"; docker run -d --name ana-e2e-pg -e POSTGRES_PASSWORD="${PG_PASSWORD}" -e POSTGRES_DB=ana -p "127.0.0.1:${PG_PORT}:5432" postgres:17-alpine >/dev/null
echo "== MinIO (object storage stand-in)"; docker run -d --name ana-e2e-minio -e MINIO_ROOT_USER=e2eminio -e MINIO_ROOT_PASSWORD=e2eminio-secret -e MINIO_DEFAULT_BUCKETS=ana-e2e:public,ana-e2e-receipts -p "127.0.0.1:${MINIO_PORT}:9000" bitnamilegacy/minio:2025.7.23-debian-12-r3 >/dev/null
for i in $(seq 1 60); do docker exec ana-e2e-pg pg_isready -U postgres -q && break; sleep 1; done
for i in $(seq 1 60); do curl -fs "http://127.0.0.1:${MINIO_PORT}/minio/health/ready" >/dev/null && break; sleep 1; done

echo "== API (jar) on :${API_PORT}, tokens verified against the hosted project"
# The launch settings are written once (mode 600; the database password is the throwaway container's) so restart-api.sh can relaunch the same API.
# Generous limits: the suites make dozens of reservations and lookups from ONE address (the rate-limit suites test the real limits explicitly).
cat > "${STATE}/api.env" <<APIENV
export JAR='${JAR}'
export SPRING_APPLICATION_JSON='{"ana":{"rate-limit":{"limits":{"[reservation.submit]":{"max-requests":1000,"window":"PT10M"},"[reservation.lookup]":{"max-requests":200,"window":"PT10M"},"[account.write]":{"max-requests":500,"window":"PT10M"},"[admin.write]":{"max-requests":5000,"window":"PT1M"},"[upload.request]":{"max-requests":500,"window":"PT1M"},"[catalog.read]":{"max-requests":5000,"window":"PT1M"},"[catalog.search]":{"max-requests":2000,"window":"PT1M"},"[payment.receipt]":{"max-requests":100,"window":"PT10M"},"[payment.status]":{"max-requests":500,"window":"PT1M"}}}}}'
export SERVER_PORT='${API_PORT}'
export SPRING_DATASOURCE_URL='jdbc:postgresql://127.0.0.1:${PG_PORT}/ana' SPRING_DATASOURCE_USERNAME=postgres SPRING_DATASOURCE_PASSWORD='${PG_PASSWORD}'
export SUPABASE_JWT_ISSUER='${SB_URL%/}/auth/v1'
export ANA_CORS_ALLOWED_ORIGINS='http://127.0.0.1:${WEB_PORT}${E2E_EXTRA_CORS_ORIGINS:+,${E2E_EXTRA_CORS_ORIGINS}}' ANA_TERMS_VERSION=verification-2026-11-17
export ANA_IDENTITY_SYNC_WEBHOOK_SECRET='${WEBHOOK_SECRET}'
export ANA_RESERVATION_EXPIRY_INTERVAL=PT2S ANA_MAIL_MODE=log ANA_MAIL_CAPTURE_DIR='${STATE}/mail' ANA_WEB_BASE_URL='http://127.0.0.1:${WEB_PORT}'
export R2_ACCOUNT_ID=e2e R2_BUCKET_NAME=ana-e2e R2_RECEIPTS_BUCKET_NAME=ana-e2e-receipts R2_ACCESS_KEY_ID=e2eminio R2_SECRET_ACCESS_KEY=e2eminio-secret R2_ENDPOINT='http://127.0.0.1:${MINIO_PORT}' R2_PUBLIC_BASE_URL='http://127.0.0.1:${MINIO_PORT}/ana-e2e'
APIENV
chmod 600 "${STATE}/api.env"
export E2E_STATE_DIR="${STATE}" E2E_API_PORT="${API_PORT}"
bash "${HERE}/restart-api.sh"
for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${API_PORT}/actuator/health/readiness")" = 200 ] && break; sleep 2; done
curl -fs "http://127.0.0.1:${API_PORT}/actuator/health/readiness" >/dev/null || { echo "the API did not become ready; see ${STATE}/api.log"; exit 1; }

# E2E_WEB_SERVER chooses how the web app is served:
#   cloudflare (default)  production build on Cloudflare's static-assets runtime (dist/_redirects + dist/_headers)
#   render                production build served the way a Render static site does, with the rules of .hosting/manifest.json (scripts/serve-static.mjs)
#   dev                   the Vite development server (no production build)
SERVER="${E2E_WEB_SERVER:-cloudflare}"
echo "== web (${SERVER}) on :${WEB_PORT}, using the local API origin"
# The API origin is fixed at BUILD time (VITE_API_BASE_URL); a production build accepts plain http only for a loopback API, and only with VITE_ALLOW_LOOPBACK_HTTP_API.
export VITE_SUPABASE_URL="${SB_URL}" VITE_SUPABASE_PUBLISHABLE_KEY="${SB_KEY}" VITE_API_BASE_URL="http://127.0.0.1:${API_PORT}" VITE_ALLOW_LOOPBACK_HTTP_API=true \
  VITE_SITE_URL="http://127.0.0.1:${WEB_PORT}" VITE_ASSET_ORIGINS="http://127.0.0.1:${MINIO_PORT}" VITE_UPLOAD_ORIGINS="http://127.0.0.1:${MINIO_PORT}"
case "${SERVER}" in
  cloudflare) SERVE=(npx wrangler dev --config wrangler.dev.jsonc --port "${WEB_PORT}" --ip 127.0.0.1) ;;
  render) SERVE=(node scripts/serve-static.mjs --port "${WEB_PORT}" --rules .hosting/manifest.json) ;;
  dev) SERVE=(npx vite --port "${WEB_PORT}" --strictPort) ;;
  *) echo "unknown E2E_WEB_SERVER '${SERVER}'"; exit 2 ;;
esac
( cd "${WEB_DIR}" \
  && { [ "${SERVER}" = dev ] || npm run build > "${STATE}/web-build.log" 2>&1; } \
  && { nohup "${SERVE[@]}" > "${STATE}/web.log" 2>&1 & echo $! > "${STATE}/web.pid"; } )
for i in $(seq 1 90); do [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${WEB_PORT}/")" = 200 ] && break; sleep 2; done
curl -fs -o /dev/null "http://127.0.0.1:${WEB_PORT}/" || { echo "the web app did not start; see ${STATE}/web.log and web-build.log"; exit 1; }

# env.sh holds only what the suites need. The publishable key is public by design; the staff password is the dedicated test identity's; no privileged key is written here.
cat > "${STATE}/env.sh" <<ENV
export API_URL=http://127.0.0.1:${API_PORT} E2E_TARGET_CONFIRM=http://127.0.0.1:${API_PORT} WEB_URL=http://127.0.0.1:${WEB_PORT}
export SUPABASE_URL='${SB_URL%/}' SUPABASE_PUBLIC_KEY='${SB_KEY}'
export E2E_HOSTED_SUPABASE_PROJECT='${E2E_HOSTED_SUPABASE_PROJECT:-}' E2E_SUPABASE_DEDICATED_TEST_PROJECT='${E2E_SUPABASE_DEDICATED_TEST_PROJECT:-}'
export STAFF_EMAIL='${STAFF_EMAIL:-}' STAFF_PASSWORD='${STAFF_PASSWORD:-}'
export E2E_ASSET_BASE_URL='http://127.0.0.1:${MINIO_PORT}/ana-e2e' E2E_LOOKUP_LIMIT=200
export E2E_DB_CONTAINER=ana-e2e-pg E2E_WEBHOOK_SECRET='${WEBHOOK_SECRET}' E2E_MAIL_CAPTURE_DIR='${STATE}/mail' E2E_ARTIFACTS_DIR='${STATE}/artifacts'
ENV
chmod 600 "${STATE}/env.sh"
echo "ready. source ${STATE}/env.sh"
