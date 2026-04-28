#!/usr/bin/env bash
#
# Run mutation testing against security-critical modules.
#
# A mutant that survives ("lives") means the test suite accepts a broken
# version of the code — write a test that kills it. A mutation score
# above ~80% is healthy for this project.
#
# Takes ~20–40 minutes; run in nightly CI, not per-PR.

set -euo pipefail

cd "$(dirname "$0")/.."

: "${TRAJECTORY_TEST_DATABASE_URL:?set TRAJECTORY_TEST_DATABASE_URL=postgresql+asyncpg://...}"
: "${JWT_SECRET_KEY:?set JWT_SECRET_KEY=anything-for-tests}"

# Kill cached mutants from previous runs so we start fresh.
rm -rf .mutmut-cache

python -m pip install --quiet mutmut

# Run; exit code is non-zero when any mutant survives.
python -m mutmut run

echo
echo "── Mutmut summary ─────────────────────────────────────────────"
python -m mutmut results || true
