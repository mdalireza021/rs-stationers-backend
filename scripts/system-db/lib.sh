#!/usr/bin/env bash
# Shared helpers of the backup and restore workers. Sourced, not run.
#
# The workflows pass everything through environment variables; nothing the
# API sends is ever interpolated into a command. Secrets are never echoed,
# and `set +x` stays on: do not enable `set -x` in these scripts.
set -Eeuo pipefail
set +x

die() {
  echo "error: $*" >&2
  exit 1
}

need() {
  local name
  for name in "$@"; do
    [ -n "${!name:-}" ] || die "$name is not set"
  done
}

# Inputs come from the API, so check their shape before using them.
check_inputs() {
  [[ "$JOB_ID" =~ ^[0-9]{1,10}$ ]] || die "JOB_ID is not a number"
  [[ "$BACKUP_ID" =~ ^[0-9]{1,10}$ ]] || die "BACKUP_ID is not a number"
  [[ "$OBJECT_KEY" =~ ^(backups|uploads)/([0-9]{4}/)?[0-9a-f-]{36}\.dump$ ]] || die "OBJECT_KEY has an unexpected shape"
  [[ "$CALLBACK_URL" =~ ^https?://[A-Za-z0-9.:_-]+(/[A-Za-z0-9._~/-]*)$ ]] || die "CALLBACK_URL has an unexpected shape"
  case "$CALLBACK_URL" in
    */api/v1/internal/system/jobs/"$JOB_ID"/report) ;;
    *) die "CALLBACK_URL is not the report URL of this job" ;;
  esac
}

# The host of a postgres:// URL, without credentials, port or query.
db_host() {
  local rest="${1#*://}"
  rest="${rest#*@}"
  rest="${rest%%[/?]*}"
  echo "${rest%%:*}"
}

# pg_dump and pg_restore need a direct connection; Neon's pooler cannot run them.
require_direct_connection() {
  case "$(db_host "$DATABASE_URL_UNPOOLED")" in
    *-pooler*) die "DATABASE_URL_UNPOOLED is a pooled connection string; use Neon's direct one" ;;
  esac
}

# HMAC-SHA256 of "<job>:<kind>" with the shared secret: the per-job bearer token.
worker_token() {
  printf '%s' "$JOB_ID:$1" | openssl dgst -sha256 -hmac "$SYSTEM_WORKER_SECRET" -hex | awk '{print $NF}'
}

# report <kind> <status>; extra JSON fields (an object) come in EXTRA_FIELDS.
report() {
  local kind="$1" status="$2" body headers=(-H "Content-Type: application/json")
  body="$(jq -nc --arg kind "$kind" --arg status "$status" --arg run "${GITHUB_RUN_ID:-}" \
    '{kind: $kind, status: $status, workflowRunId: $run}')"
  if [ -n "${EXTRA_FIELDS:-}" ]; then
    body="$(jq -nc --argjson base "$body" --argjson extra "$EXTRA_FIELDS" '$base + $extra')"
  fi
  if [ -n "${VERCEL_AUTOMATION_BYPASS_SECRET:-}" ]; then
    headers+=(-H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET")
  fi
  curl -fsS --retry 5 --retry-delay 3 --retry-all-errors --max-time 30 \
    -X POST "${headers[@]}" \
    -H "Authorization: Bearer $(worker_token "$kind")" \
    --data "$body" "$CALLBACK_URL" >/dev/null || echo "warning: could not report $status to the API" >&2
}

# Makes a message safe to send back: no connection strings, no keys.
sanitize() {
  sed -E \
    -e 's#(postgres(ql)?://)[^@/[:space:]]+@#\1***@#g' \
    -e 's#(X-Amz-[A-Za-z-]+=)[^&[:space:]]+#\1***#g' \
    -e 's#(Bearer )[A-Za-z0-9._~+/=-]+#\1***#g' \
    -e 's#(password|secret|token|key)=[^[:space:]]+#\1=***#gI' | head -c 1500
}

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'; else shasum -a 256 "$1" | awk '{print $1}'; fi
}

size_of() {
  wc -c <"$1" | tr -d ' '
}

# Storage: S3-compatible (the default) or a directory (self-test only).
storage_put() { # <file> <key>
  case "${STORAGE_DRIVER:-s3}" in
    dir) mkdir -p "$(dirname "$STORAGE_DIR/$2")" && cp "$1" "$STORAGE_DIR/$2" ;;
    *) aws s3 cp --only-show-errors --endpoint-url "$S3_ENDPOINT" "$1" "s3://$S3_BUCKET/$2" ;;
  esac
}

storage_get() { # <key> <file>
  case "${STORAGE_DRIVER:-s3}" in
    dir) cp "$STORAGE_DIR/$1" "$2" ;;
    *) aws s3 cp --only-show-errors --endpoint-url "$S3_ENDPOINT" "s3://$S3_BUCKET/$1" "$2" ;;
  esac
}

# Cloudflare R2 rejects the extra checksums newer AWS CLIs add by default.
export AWS_REQUEST_CHECKSUM_CALCULATION="${AWS_REQUEST_CHECKSUM_CALCULATION:-when_required}"
export AWS_RESPONSE_CHECKSUM_VALIDATION="${AWS_RESPONSE_CHECKSUM_VALIDATION:-when_required}"
export AWS_DEFAULT_REGION="${S3_REGION:-auto}"
