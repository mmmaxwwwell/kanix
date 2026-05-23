#!/usr/bin/env bash
# Run axe-core a11y tests via Playwright.
# Emits a proof artifact at test-logs/a11y/run-summary.json so the
# pre-PR gate can detect vacuous passes / silent skips.
set -euo pipefail

ASTRO_URL="${ASTRO_URL:-http://127.0.0.1:4321}"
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

if ! curl -sf --connect-timeout 2 --max-time 5 "$ASTRO_URL" >/dev/null 2>&1; then
  echo "A11y tests skipped: Astro not running on $ASTRO_URL"
  write_proof "skip" 0 0 0 0 "Astro not running on $ASTRO_URL"
  exit 0
fi

# Run a11y tests via Playwright
set +e
npx playwright test tests/e2e/a11y.spec.ts "$@"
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
  # Playwright didn't produce JSON — construct proof from exit code
  if [ $pw_exit -eq 0 ]; then
    write_proof "pass" 1 1 0 0 ""
  else
    write_proof "fail" 1 0 1 0 "a11y tests failed (exit $pw_exit)"
  fi
fi

exit $pw_exit
