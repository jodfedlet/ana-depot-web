#!/usr/bin/env bash
# Kept for existing callers: the full regression is run by the unified local runner (testing/run.mjs, docs/testing/local-setup.md).
#   npm run test:full-regression   ==   node testing/run.mjs full-regression
exec node "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/testing/run.mjs" full-regression "$@"
