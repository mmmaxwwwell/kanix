#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCAD_DIR="$REPO_ROOT/scad"
PROOF_DIR="$REPO_ROOT/test-logs/scad"
PROOF_FILE="$PROOF_DIR/run-summary.json"
mkdir -p "$PROOF_DIR"

FAILED=0
PASSED=0

for scad in "$SCAD_DIR"/*.scad "$SCAD_DIR"/plates/*.scad; do
  # Use a relative-ish name so plates/ files are distinguishable in output.
  name="${scad#$SCAD_DIR/}"

  tmpfile="$(mktemp /tmp/kanix-test-XXXXXX.stl)"
  if openscad -o "$tmpfile" "$scad" 2>&1; then
    if [[ -s "$tmpfile" ]]; then
      echo "PASS: $name"
      PASSED=$((PASSED + 1))
    else
      echo "FAIL: $name (empty output)"
      FAILED=$((FAILED + 1))
    fi
  else
    echo "FAIL: $name (compilation error)"
    FAILED=$((FAILED + 1))
  fi
  rm -f "$tmpfile"
done

echo ""
echo "Results: $PASSED passed, $FAILED failed"

EXECUTED=$((PASSED + FAILED))
if [[ $FAILED -gt 0 ]]; then
  STATUS="fail"
elif [[ $EXECUTED -eq 0 ]]; then
  STATUS="fail"
else
  STATUS="pass"
fi
REASON=""
if [[ $EXECUTED -eq 0 ]]; then
  REASON="No .scad files found to compile"
fi

cat > "$PROOF_FILE" <<EOJSON
{
  "status": "$STATUS",
  "executed": $EXECUTED,
  "passed": $PASSED,
  "failed": $FAILED,
  "reason_if_zero": "$REASON"
}
EOJSON

if [[ $FAILED -gt 0 || $EXECUTED -eq 0 ]]; then
  exit 1
fi
