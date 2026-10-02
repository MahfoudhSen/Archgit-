#!/usr/bin/env bash
# Applies the Supabase migrations to a throwaway local Postgres database and
# runs the RLS tests against it. Needs psql and a reachable Postgres server
# (PGHOST/PGUSER/etc. as usual). Usage: npm run test:db
set -euo pipefail

cd "$(dirname "$0")/.."
DB="vilopran_test_$$"

createdb "$DB"
trap 'dropdb --if-exists "$DB" >/dev/null 2>&1 || true' EXIT

run() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1"; }

run supabase/tests/_supabase_stub.sql
for migration in supabase/migrations/*.sql; do
  echo "Applying $migration"
  run "$migration"
done
run supabase/tests/rls.test.sql
