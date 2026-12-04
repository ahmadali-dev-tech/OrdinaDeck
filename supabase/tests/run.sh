#!/usr/bin/env bash
# Tests the migration + Row Level Security on a throwaway database. Needs psql and a reachable Postgres (set PGHOST/PGUSER as usual).
set -euo pipefail
cd "$(dirname "$0")"; DB="od_test_$$"
createdb "$DB"; trap 'dropdb --if-exists "$DB"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f stub_auth.sql -f ../migrations/20261201000000_init.sql -f rls.sql | grep -E "PASSED|ERROR|FAIL" || true
