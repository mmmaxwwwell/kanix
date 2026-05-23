#!/usr/bin/env bash
# verify-holes.sh — CI gate per FR-203
# Iterates every model referenced from attachments.ts, plates.ts, and
# belt-clips.ts; asserts a <model>.holes.json exists next to the .scad
# source and contains anchors[] with at least one entry.
# Exits non-zero on first failure with the offending filename.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DATA_DIR="$REPO_ROOT/site/src/data"
PROOF_DIR="$REPO_ROOT/test-logs/holes"
PROOF_FILE="$PROOF_DIR/run-summary.json"
mkdir -p "$PROOF_DIR"

write_proof() {
  local status="$1" executed="$2" reason="$3"
  cat > "$PROOF_FILE" <<EOJSON
{
  "status": "$status",
  "executed": $executed,
  "passed": $executed,
  "failed": 0,
  "reason_if_zero": "$reason"
}
EOJSON
}

REGISTRIES=(
  "$DATA_DIR/attachments.ts"
  "$DATA_DIR/plates.ts"
  "$DATA_DIR/belt-clips.ts"
)

checked=0

for registry in "${REGISTRIES[@]}"; do
  if [[ ! -f "$registry" ]]; then
    echo "FAIL: registry file not found: $registry" >&2
    write_proof "fail" 0 "Registry file not found: $registry"
    exit 1
  fi

  # Extract scadFile values from TypeScript registry files.
  # Matches lines like:  scadFile: "scad/foo.scad"  or  scadFile: 'scad/foo.scad'
  scad_files=$(grep -oP "scadFile:\s*['\"]\\K[^'\"]+" "$registry" || true)

  while IFS= read -r scad_path; do
    [[ -z "$scad_path" ]] && continue

    abs_scad="$REPO_ROOT/$scad_path"
    # .holes.json sits next to the .scad file with the same basename
    holes_json="${abs_scad%.scad}.holes.json"

    if [[ ! -f "$holes_json" ]]; then
      echo "FAIL: missing holes JSON for $scad_path — expected $holes_json" >&2
      write_proof "fail" "$checked" "Missing holes JSON for $scad_path"
      exit 1
    fi

    # Validate anchors[] exists and has at least one entry.
    # Uses node for portable JSON parsing (available in the Nix devshell).
    anchor_count=$(node -e "
      const data = require('$holes_json');
      if (!Array.isArray(data.anchors)) { process.exit(2); }
      console.log(data.anchors.length);
    " 2>/dev/null) || {
      echo "FAIL: $holes_json does not contain a valid anchors[] array" >&2
      write_proof "fail" "$checked" "$holes_json has no valid anchors[] array"
      exit 1
    }

    if [[ "$anchor_count" -lt 1 ]]; then
      echo "FAIL: $holes_json has zero anchors" >&2
      write_proof "fail" "$checked" "$holes_json has zero anchors"
      exit 1
    fi

    checked=$((checked + 1))
  done <<< "$scad_files"
done

if [[ "$checked" -eq 0 ]]; then
  echo "WARN: no models found in registries — registries may not exist yet" >&2
  write_proof "fail" 0 "No models found in registries"
  exit 1
fi

write_proof "pass" "$checked" ""
echo "OK: verified $checked model(s) — all have valid .holes.json with anchors"
