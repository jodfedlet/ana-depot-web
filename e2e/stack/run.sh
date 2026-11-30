#!/usr/bin/env bash
# One command for a developer or CI: start the disposable stack, run the Chromium acceptance suite against it, always tear the stack down.
#   npm run test:e2e:chromium:stack        (hosted-project variables as described in e2e/stack/up.sh and docs/e2e.md)
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_DIR="$(cd "${HERE}/../.." && pwd)"
STATE="${E2E_STATE_DIR:-${TMPDIR:-/tmp}/ana-e2e}"; export E2E_STATE_DIR="${STATE}"
trap 'bash "${HERE}/down.sh"' EXIT
bash "${HERE}/up.sh" || exit $?
# shellcheck disable=SC1091
source "${STATE}/env.sh"
cd "${WEB_DIR}" && node e2e/run-all.mjs
