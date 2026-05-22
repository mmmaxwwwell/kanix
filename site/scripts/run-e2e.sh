#!/usr/bin/env bash
# Wrapper for Playwright E2E tests that gracefully skips when required
# services (API on :3000, Astro on :4321) are not running.
set -euo pipefail

ASTRO_URL="${ASTRO_URL:-http://127.0.0.1:4321}"
API_URL="${API_URL:-http://127.0.0.1:3000}"

if ! curl -sf --connect-timeout 2 --max-time 5 "$ASTRO_URL" >/dev/null 2>&1; then
  echo "E2E skipped: Astro not running on $ASTRO_URL"
  exit 0
fi

if ! curl -sf --connect-timeout 2 --max-time 5 "$API_URL/health" >/dev/null 2>&1; then
  echo "E2E skipped: API not running on $API_URL"
  exit 0
fi

exec npx playwright test "$@"
