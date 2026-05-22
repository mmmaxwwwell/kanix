#!/usr/bin/env bash
# Wrapper for integration tests that gracefully skips when the database
# is unreachable (even if DATABASE_URL is set in .env).
set -euo pipefail

DB_URL="${DATABASE_URL:-}"

if [ -z "$DB_URL" ]; then
  echo "Integration tests skipped: DATABASE_URL not set"
  exit 0
fi

# Extract host and port from DATABASE_URL for a quick connectivity check.
# Handles postgresql://user:pass@host:port/db format.
DB_HOST=$(echo "$DB_URL" | sed -n 's|.*@\([^:/]*\).*|\1|p')
DB_PORT=$(echo "$DB_URL" | sed -n 's|.*:\([0-9]*\)/.*|\1|p')
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"

# Use pg_isready if available, otherwise fall back to a TCP probe
if command -v pg_isready >/dev/null 2>&1; then
  if ! pg_isready -h "$DB_HOST" -p "$DB_PORT" -t 2 >/dev/null 2>&1; then
    echo "Integration tests skipped: database not reachable at $DB_HOST:$DB_PORT"
    exit 0
  fi
elif command -v nc >/dev/null 2>&1; then
  if ! nc -z -w 2 "$DB_HOST" "$DB_PORT" 2>/dev/null; then
    echo "Integration tests skipped: database not reachable at $DB_HOST:$DB_PORT"
    exit 0
  fi
else
  # No connectivity tool available; attempt a quick bash /dev/tcp probe
  if ! (echo >/dev/tcp/"$DB_HOST"/"$DB_PORT") 2>/dev/null; then
    echo "Integration tests skipped: database not reachable at $DB_HOST:$DB_PORT"
    exit 0
  fi
fi

exec vitest run --config vitest.integration.config.ts
