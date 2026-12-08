#!/usr/bin/env bash
# Applies every migration to a DISPOSABLE plain-Postgres database (with minimal stand-ins for Supabase's
# auth/storage schemas) and runs the security suite. Exits non-zero if any check fails.
#
#   supabase/tests/run.sh postgresql://postgres:postgres@localhost:5432/postgres
#
# Never point this at a real Supabase project: the stubs create roles and the auth/storage schemas.
set -euo pipefail
URL="${1:?usage: run.sh <url of a throwaway Postgres database>}"
root="$(cd "$(dirname "$0")/.." && pwd)"
sql() { psql "$URL" -v ON_ERROR_STOP=1 -q "$@" 2>&1 | grep -v -e 'WARNING:  wal_level' -e '^HINT:  Set wal_level' || true; }

sql -f "$root/tests/supabase_stubs.sql"
for f in "$root"/migrations/*.sql; do echo "applying $(basename "$f")"; psql "$URL" -v ON_ERROR_STOP=1 -q -f "$f"; done
psql "$URL" -q -f "$root/tests/rls_test.sql" >/dev/null 2>&1 || true

psql "$URL" -At -c "select 'FAIL  ' || name || '  -> ' || detail from _res where not pass order by name"
read -r total failed < <(psql "$URL" -At -F' ' -c "select count(*), count(*) filter (where not pass) from _res")
echo "security suite: $((total - failed))/$total passed"
[ "$failed" -eq 0 ]
