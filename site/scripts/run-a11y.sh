#!/usr/bin/env bash
# Run axe-core a11y tests via Playwright.
# Requires Astro dev/preview server running on $ASTRO_URL (default :4321).
set -euo pipefail

ASTRO_URL="${ASTRO_URL:-http://127.0.0.1:4321}"

if ! curl -sf --connect-timeout 2 --max-time 5 "$ASTRO_URL" >/dev/null 2>&1; then
  echo "A11y tests skipped: Astro not running on $ASTRO_URL"
  exit 0
fi

exec npx playwright test tests/e2e/a11y.spec.ts "$@"
