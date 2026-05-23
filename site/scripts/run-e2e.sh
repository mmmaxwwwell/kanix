#!/usr/bin/env bash
# Wrapper for Playwright E2E tests that emits a proof artifact
# at test-logs/e2e/run-summary.json regardless of whether tests
# ran or were skipped. A skip produces executed: 0 so the pre-PR
# gate can detect vacuous passes.
set -euo pipefail

API_URL="${API_URL:-http://127.0.0.1:3000}"
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PROOF_DIR="$REPO_ROOT/test-logs/e2e"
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

# Playwright's webServer config auto-starts Astro preview when it
# is not already running — no preflight check needed for Astro.
#
# When the API is not reachable, run only static-site smoke tests
# (smoke, anon-workflows, vr-presets) which verify the built site
# renders correctly without requiring the backend.
PW_ARGS=("$@")
if ! curl -sf --connect-timeout 2 --max-time 5 "$API_URL/health" >/dev/null 2>&1; then
  echo "API not reachable at $API_URL — running static-site E2E tests only"
  # Strip any --project flags from caller args — we force chromium
  # because webkit may not be installed on NixOS.
  FILTERED=()
  skip_next=false
  for arg in "$@"; do
    if $skip_next; then skip_next=false; continue; fi
    case "$arg" in
      --project=*) continue ;;
      --project)   skip_next=true; continue ;;
      *)           FILTERED+=("$arg") ;;
    esac
  done
  PW_ARGS=(--project=chromium \
    smoke.spec.ts vr-presets.spec.ts \
    "${FILTERED[@]}")
fi

# Run Playwright from the site/ directory so it finds playwright.config.ts.
# The runner invokes this script from the repo root, but Playwright needs
# the config to discover projects and the webServer block.
SITE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
set +e
(cd "$SITE_DIR" && npx playwright test "${PW_ARGS[@]}")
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
  write_proof "fail" 0 0 0 0 "Playwright ran but produced no results JSON"
fi

exit $pw_exit
