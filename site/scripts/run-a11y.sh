#!/usr/bin/env bash
# Run axe-core a11y tests via Playwright.
# Emits a proof artifact at test-logs/a11y/run-summary.json so the
# pre-PR gate can detect vacuous passes / silent skips.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PROOF_DIR="$REPO_ROOT/test-logs/a11y"
PROOF_FILE="$PROOF_DIR/run-summary.json"
mkdir -p "$PROOF_DIR"

write_proof() {
  local status="$1" executed="$2" passed="$3" failed="$4" skipped="$5" reason="$6"
  cat > "$PROOF_FILE" <<EOJSON
{
  "status": "$status",
  "executed": $executed,
  "passed": $passed,
  "failed": $failed,
  "skipped": $skipped,
  "reason_if_zero": "$reason"
}
EOJSON
}

# Auto-detect system Chromium when PLAYWRIGHT_CHROMIUM_EXECUTABLE is unset.
# Nix-provided browsers work; Playwright-downloaded ones need glibc patching.
if [ -z "${PLAYWRIGHT_CHROMIUM_EXECUTABLE:-}" ]; then
  for bin in google-chrome-stable chromium chromium-browser; do
    if command -v "$bin" >/dev/null 2>&1; then
      export PLAYWRIGHT_CHROMIUM_EXECUTABLE="$(command -v "$bin")"
      break
    fi
  done
fi

# No preflight checks — Playwright's webServer config auto-starts
# Astro preview when it is not already running.

# Direct Playwright JSON output to the a11y proof directory so the
# post-processing step below can find it.
export PW_JSON_OUTPUT="$PROOF_DIR/playwright-results.json"

# Run a11y tests from the site/ directory so Playwright finds its config.
SITE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
set +e
(cd "$SITE_DIR" && npx playwright test --project=chromium tests/e2e/a11y.spec.ts "$@")
pw_exit=$?
set -e

# Post-process Playwright JSON into run-summary.json
PW_JSON="$PROOF_DIR/playwright-results.json"
if [ -f "$PW_JSON" ]; then
  node -e "
    const r = JSON.parse(require('fs').readFileSync('$PW_JSON','utf-8'));
    const s = r.stats || {};
    const executed = (s.expected || 0) + (s.unexpected || 0) + (s.flaky || 0);
    const passed = (s.expected || 0) + (s.flaky || 0);
    const failed = s.unexpected || 0;
    const skipped = s.skipped || 0;
    const status = failed > 0 ? 'fail' : executed > 0 ? 'pass' : 'fail';
    const reason = executed === 0 ? 'Playwright ran but executed 0 tests' : '';
    const out = { status, executed, passed, failed, skipped, reason_if_zero: reason };
    require('fs').writeFileSync('$PROOF_FILE', JSON.stringify(out, null, 2));
  "
else
  write_proof "fail" 0 0 0 0 "Playwright produced no results JSON"
fi

exit $pw_exit
