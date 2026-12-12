#!/usr/bin/env bash
# Backup worker: pg_dump -Fc of the development database into private storage.
# Run by .github/workflows/db-backup.yml. Needs (environment): JOB_ID, BACKUP_ID,
# OBJECT_KEY, CALLBACK_URL, DATABASE_URL_UNPOOLED (direct Neon URL of the dev
# branch), SYSTEM_WORKER_SECRET, and S3_* for storage.
set -Eeuo pipefail
set +x
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

need JOB_ID BACKUP_ID OBJECT_KEY CALLBACK_URL DATABASE_URL_UNPOOLED SYSTEM_WORKER_SECRET
check_inputs
require_direct_connection

WORK="$(mktemp -d)"
LOG="$WORK/error.log"
trap 'rm -rf "$WORK"' EXIT
fail() {
  local message
  message="$(sanitize <"$LOG" 2>/dev/null || true)"
  EXTRA_FIELDS="$(jq -nc --arg error "${1:-backup failed}: $message" '{error: $error}')" report backup FAILED
  exit 1
}
trap 'fail "backup failed"' ERR

report backup RUNNING
FILE="$WORK/backup.dump"

# Custom format, no ownership or privileges (Neon roles differ per project),
# no -C/--create (Neon's databases are created by the platform), one database.
pg_dump --format=custom --no-owner --no-privileges --compress=6 \
  --file "$FILE" --dbname "$DATABASE_URL_UNPOOLED" 2>"$LOG"

# The archive must be readable end to end before it is trusted.
pg_restore --list "$FILE" >/dev/null 2>"$LOG"

SERVER_VERSION="$(psql "$DATABASE_URL_UNPOOLED" -Atc 'show server_version' 2>"$LOG" | awk '{print $1}')"
SHA="$(sha256_of "$FILE")"
SIZE="$(size_of "$FILE")"

storage_put "$FILE" "$OBJECT_KEY" 2>"$LOG"

EXTRA_FIELDS="$(jq -nc --arg sha "$SHA" --argjson size "$SIZE" --arg pg "$SERVER_VERSION" \
  '{sha256: $sha, sizeBytes: $size, pgVersion: $pg}')" report backup COMPLETED
echo "Backup $BACKUP_ID done: $SIZE bytes, sha256 $SHA"
