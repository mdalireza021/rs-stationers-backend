#!/usr/bin/env bash
# Restore worker: pg_restore of a verified, system-generated dump into the
# development database only. Run by .github/workflows/db-restore.yml.
# Needs (environment): JOB_ID, BACKUP_ID, OBJECT_KEY, CALLBACK_URL,
# EXPECTED_SHA256, DEV_DB_HOST (the only host it may write to),
# DATABASE_URL_UNPOOLED, SYSTEM_WORKER_SECRET, and S3_* for storage.
set -Eeuo pipefail
set +x
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

need JOB_ID BACKUP_ID OBJECT_KEY CALLBACK_URL EXPECTED_SHA256 DEV_DB_HOST DATABASE_URL_UNPOOLED SYSTEM_WORKER_SECRET
check_inputs
[[ "$EXPECTED_SHA256" =~ ^[0-9a-f]{64}$ ]] || die "EXPECTED_SHA256 is not a SHA-256"
require_direct_connection

# Never write anywhere but the development database.
[ "$(db_host "$DATABASE_URL_UNPOOLED")" = "$DEV_DB_HOST" ] || die "the database host is not the allowed development host"

WORK="$(mktemp -d)"
LOG="$WORK/error.log"
trap 'rm -rf "$WORK"' EXIT
fail() {
  local message
  message="$(sanitize <"$LOG" 2>/dev/null || true)"
  EXTRA_FIELDS="$(jq -nc --arg error "${1:-restore failed}: $message" '{error: $error}')" report restore FAILED
  exit 1
}
trap 'fail "restore failed"' ERR

report restore RUNNING
FILE="$WORK/restore.dump"
storage_get "$OBJECT_KEY" "$FILE" 2>"$LOG"

# 1. The file is the one the API verified.
[ "$(sha256_of "$FILE")" = "$EXPECTED_SHA256" ] || { echo "checksum mismatch" >"$LOG"; fail "the file's SHA-256 differs from the verified one"; }
[ "$(head -c 5 "$FILE")" = "PGDMP" ] || { echo "not a custom-format archive" >"$LOG"; fail "not a pg_dump custom-format archive"; }

# 2. The archive is readable and not from a newer PostgreSQL than the target.
pg_restore --list "$FILE" >"$WORK/toc.txt" 2>"$LOG"
DUMP_MAJOR="$(sed -nE 's/^; Dumped from database version ([0-9]+).*/\1/p' "$WORK/toc.txt" | head -1)"
TARGET_MAJOR="$(psql "$DATABASE_URL_UNPOOLED" -Atc 'show server_version_num' 2>"$LOG" | cut -c1-2)"
if [ -n "$DUMP_MAJOR" ] && [ "$DUMP_MAJOR" -gt "$TARGET_MAJOR" ]; then
  echo "dump is PostgreSQL $DUMP_MAJOR, target is $TARGET_MAJOR" >"$LOG"
  fail "the dump is from a newer PostgreSQL than the target"
fi

# 3. All or nothing: one transaction, stop at the first error. Ownership and
#    privileges are skipped because Neon role names differ between projects.
pg_restore --clean --if-exists --no-owner --no-privileges \
  --single-transaction --exit-on-error \
  --dbname "$DATABASE_URL_UNPOOLED" "$FILE" 2>"$LOG"

# 4. Post-restore validation: the schema and the migrations are there.
q() { psql "$DATABASE_URL_UNPOOLED" -Atc "$1" 2>"$LOG"; }
TABLES="$(q "select count(*) from information_schema.tables where table_schema in ('public','catalog')")"
MIGRATIONS="$(q "select count(*) from drizzle.__drizzle_migrations")"
CUSTOMERS="$(q "select count(*) from customers")"
if [ "$TABLES" -lt 20 ] || [ "$MIGRATIONS" -lt 1 ]; then
  echo "tables=$TABLES migrations=$MIGRATIONS" >"$LOG"
  fail "post-restore validation failed"
fi

EXTRA_FIELDS="$(jq -nc --argjson t "$TABLES" --argjson m "$MIGRATIONS" --argjson c "$CUSTOMERS" \
  '{validation: {tables: $t, migrations: $m, customers: $c}}')" report restore COMPLETED
echo "Restore $BACKUP_ID done: $TABLES tables, $MIGRATIONS migrations, $CUSTOMERS customers"
