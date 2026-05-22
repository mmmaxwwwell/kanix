#!/usr/bin/env bash
# extract-holes.sh — SCAD hole extractor per FR-201, FR-202, FR-204.
#
# For each .scad model referenced from the registries (modules.ts, or
# attachments.ts / plates.ts / belt-clips.ts when they exist), extracts
# BOSL2 named_anchor() bolt-hole positions and emits <model>.holes.json
# next to the source .scad file.
#
# Approach: generates a temp echo-wrapper SCAD that calls the model's
# anchor function and echoes each anchor in a parseable format. Runs
# OpenSCAD on the wrapper (--export-format=csg), then pipes echo output
# to site/scripts/parse-csg.mjs.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA_DIR="$REPO_ROOT/site/src/data"
PARSE_SCRIPT="$REPO_ROOT/site/scripts/parse-csg.mjs"
SCAD_DIR="$REPO_ROOT/scad"

# Temp directory for wrapper files and CSG output.
TMPDIR_EXTRACT="$(mktemp -d)"
trap 'rm -rf "$TMPDIR_EXTRACT"' EXIT

# Collect scadFile paths from all available registries.
collect_scad_files() {
  local registries=()
  for f in "$DATA_DIR/attachments.ts" "$DATA_DIR/plates.ts" "$DATA_DIR/belt-clips.ts"; do
    [ -f "$f" ] && registries+=("$f")
  done
  # Fall back to modules.ts if none of the Phase 4 registries exist yet.
  if [ ${#registries[@]} -eq 0 ]; then
    registries=("$DATA_DIR/modules.ts")
  fi

  for registry in "${registries[@]}"; do
    grep -oP "scadFile:\s*['\"]\\K[^'\"]+" "$registry" 2>/dev/null || true
  done | sort -u
}

# Generate an echo-wrapper SCAD that outputs KANIX_ANCHOR lines.
#
# $1 — absolute path to the fixture .scad file
# $2 — path to write the temp wrapper (must be in the same dir as the fixture)
generate_echo_wrapper() {
  local fixture="$1"
  local wrapper="$2"
  local fixture_dir
  fixture_dir="$(dirname "$fixture")"

  # Detect model type from the fixture's include/use lines.
  local is_plate=false is_belt_clip=false is_wuben_c3=false
  local is_clicker=false is_carabiner=false
  local grid_var="" grid_size=""

  if grep -q 'use <.*kanix-plate\.scad>' "$fixture"; then
    is_plate=true
  fi
  if grep -q 'use <.*belt-clip\.scad>' "$fixture"; then
    is_belt_clip=true
  fi
  if grep -q 'use <.*wuben-c3-holster\.scad>' "$fixture"; then
    is_wuben_c3=true
  fi
  if grep -q 'use <.*clicker-holder\.scad>' "$fixture"; then
    is_clicker=true
  fi
  if grep -q 'use <.*carabiner-clip\.scad>' "$fixture"; then
    is_carabiner=true
  fi

  # Extract the grid preset variable name (e.g. kanix_grid_3x3).
  grid_var=$(grep -oP 'kanix_grid_\d+x\d+' "$fixture" | head -1 || true)

  # For old-style models, extract kanix_grid_size.
  if [ -z "$grid_var" ]; then
    grid_size=$(grep -oP 'kanix_grid_size\s*=\s*\K\d+' "$fixture" | head -1 || true)
  fi

  # Determine include path prefix for plates (which use ../ paths).
  local include_prefix=""
  if [[ "$fixture_dir" == */plates ]]; then
    include_prefix="../"
  fi

  # Build the wrapper.
  {
    echo "// Auto-generated echo wrapper for anchor extraction"
    echo "include <${include_prefix}lib/presets.scad>"
    echo "include <${include_prefix}lib/common.scad>"
    echo "include <${include_prefix}lib/anchors.scad>"

    if $is_plate; then
      echo "use <${include_prefix}lib/kanix-plate.scad>"
      if [ -n "$grid_var" ]; then
        echo "_cols = preset_get($grid_var, \"hole_cols\");"
        echo "_rows = preset_get($grid_var, \"hole_rows\");"
        echo "_anchors = kanix_plate_anchors(_cols, _rows);"
      fi
    elif $is_belt_clip; then
      echo "use <${include_prefix}lib/belt-clip.scad>"
      echo "_anchors = belt_clip_anchors($grid_var);"
    elif $is_wuben_c3; then
      echo "use <${include_prefix}lib/wuben-c3-holster.scad>"
      echo "_anchors = wuben_c3_holster_anchors($grid_var);"
    elif $is_clicker; then
      echo "use <${include_prefix}lib/clicker-holder.scad>"
      echo "_anchors = clicker_holder_anchors($grid_var);"
    elif $is_carabiner; then
      echo "use <${include_prefix}lib/carabiner-clip.scad>"
      local hcols hrows
      hcols=$(grep -oP 'hole_cols\s*=\s*\K\d+' "$fixture" | head -1 || true)
      hrows=$(grep -oP 'hole_rows\s*=\s*\K\d+' "$fixture" | head -1 || true)
      if [ -n "$hcols" ] && [ -n "$hrows" ]; then
        echo "_anchors = carabiner_clip_anchors($grid_var, $hcols, $hrows);"
      else
        echo "_anchors = carabiner_clip_anchors($grid_var);"
      fi
    elif [ -n "$grid_var" ]; then
      echo "use <${include_prefix}lib/mounting-plate.scad>"
      echo "_anchors = mounting_plate_anchors($grid_var);"
    elif [ -n "$grid_size" ]; then
      echo "_gs = $grid_size;"
      echo "_co = (_gs - 1) / 2;"
      echo "_ro = (_gs - 1) / 2;"
      echo "_anchors = [for (c = [0 : _gs - 1])"
      echo "    for (r = [0 : _gs - 1])"
      echo "        named_anchor(str(\"bolt_\", c+1, \"_\", r+1),"
      echo "            [(c - _co) * kanix_hole_spacing, (r - _ro) * kanix_hole_spacing, 0])"
      echo "];"
    else
      # Default to 3x3 grid (the most common Kanix grid).
      echo "_gs = 3;"
      echo "_co = (_gs - 1) / 2;"
      echo "_ro = (_gs - 1) / 2;"
      echo "_anchors = [for (c = [0 : _gs - 1])"
      echo "    for (r = [0 : _gs - 1])"
      echo "        named_anchor(str(\"bolt_\", c+1, \"_\", r+1),"
      echo "            [(c - _co) * kanix_hole_spacing, (r - _ro) * kanix_hole_spacing, 0])"
      echo "];"
    fi

    # Echo each anchor in the parseable format.
    echo 'for (_i = [0 : len(_anchors) - 1]) {'
    echo '  _a = _anchors[_i];'
    echo '  echo(str("KANIX_ANCHOR|", _a[0], "|", _a[1][0], "|", _a[1][1], "|", _a[1][2], "|", _a[2][0], "|", _a[2][1], "|", _a[2][2]));'
    echo '}'
  } > "$wrapper"
}

extracted=0
failed=0
skipped=0

while IFS= read -r scad_path; do
  [ -z "$scad_path" ] && continue

  abs_scad="$REPO_ROOT/$scad_path"
  if [ ! -f "$abs_scad" ]; then
    echo "SKIP: $scad_path (file not found)" >&2
    skipped=$((skipped + 1))
    continue
  fi

  model_name="$(basename "$scad_path")"
  holes_json="${abs_scad%.scad}.holes.json"
  scad_dir="$(dirname "$abs_scad")"

  # Place wrapper next to the fixture so relative includes resolve.
  wrapper="$scad_dir/.extract-holes-tmp-${model_name}"
  csg_out="$TMPDIR_EXTRACT/${model_name%.scad}.csg"

  generate_echo_wrapper "$abs_scad" "$wrapper"

  # Run OpenSCAD with CSG export (fast — no mesh rendering).
  # Echo output goes to stderr; merge stderr into stdout for parsing.
  openscad_output=$(openscad --export-format=csg -o "$csg_out" "$wrapper" 2>&1 || true)
  rm -f "$wrapper" "$csg_out"

  # Parse the output and write .holes.json.
  if echo "$openscad_output" | node "$PARSE_SCRIPT" "$model_name" > "$holes_json" 2>/dev/null; then
    echo "OK: $scad_path -> $(basename "$holes_json")"
    extracted=$((extracted + 1))
  else
    echo "FAIL: $scad_path — no anchors extracted" >&2
    rm -f "$holes_json"
    failed=$((failed + 1))
  fi

done < <(collect_scad_files)

echo ""
echo "Extraction complete: $extracted OK, $failed failed, $skipped skipped"

if [ "$failed" -gt 0 ]; then
  exit 1
fi
