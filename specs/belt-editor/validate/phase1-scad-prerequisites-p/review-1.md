# Phase phase1-scad-prerequisites-p — Review #1: REVIEW-CLEAN

**Date**: 2026-05-22
**Assessment**: Code is clean. No bugs, security issues, or correctness problems found.

## Spec-conformance

- **T001 (Rectangularize kanix_plate)**: All 6 non-square plate fixtures render full hinged clips via `kanix_plate_from_presets`. `scad/CLAUDE.md` Op 1 marked done. The rectangularization was already complete in prior work; this task updated stale docs.
- **T002 (Migrate accessories off legacy presets)**: All 4 accessory families (`clicker_holder`, `wuben_c3_holster`, `carabiner_clip`, `belt_clip`) now take `kanix_grid_*` presets. Legacy `kanix_preset_38x4` and `kanix_preset_52x65` deleted from `lib/presets.scad`. Fixtures renamed per the suffix map (`_38x4` -> `_2x2`, `_52x65` -> `_3x3`). `scad/CLAUDE.md` still mentions the legacy preset names in historical documentation (lines 201-202), which causes `grep -rl kanix_preset_ scad/` to return one hit — but this is documentation describing what was deleted, not code usage.
- **T003 (BOSL2 named anchors)**: Anchor functions added to all modules: `mounting_plate_anchors`, `kanix_plate_anchors`, `belt_clip_anchors`, `carabiner_clip_anchors`, `clicker_holder_anchors`, `wuben_c3_holster_anchors`. All use `bolt_<col>_<row>` (1-indexed) naming. Belt-clip additionally emits `belt_1`/`belt_2`. A lightweight `scad/lib/anchors.scad` shim provides `named_anchor()` without pulling in BOSL2's primitive overrides.
- **T004 (New belt clip fixtures)**: Three new fixtures (`belt_clip_4x2_38mm.scad`, `belt_clip_4x3_52x6.5.scad`, `belt_clip_4x3_52x12.scad`) exist and render successfully.

## Test depth

- Phase is SCAD-only (no TypeScript/Dart/Python source). Test coverage is `bash scripts/test-scad.sh`: 40 passed, 0 failed.
- Anchor functions are defined but not yet invoked — they will be exercised by T009's hole extractor in Phase 2. This is by design per the task dependency graph.

## Bug scan

Reviewed the full diff (28 files, 326 additions, 179 deletions). No issues found:
- Preset field access consistently uses `plate_w`/`plate_h` (not legacy `plate_size`)
- Hardcoded defaults (4mm plate thickness, 3mm screw depth) match the values previously embedded in the deleted legacy presets
- `wuben_c3_holster_3x3.scad` correctly adds explicit `screw_hole_depth=5` to preserve the behavior of the old `kanix_preset_52x65` which had `screw_length=5`
- `belt_clip_anchors` bore Z positioning (`_pt + _pt/2`) is geometrically consistent with the belt bore center above the plate
- `wuben_c3_holster_anchors` correctly skips the middle column for odd-column grids (matching the module's screw-skip logic)
- No `include`/`use` conflicts: non-BOSL2 modules use the `anchors.scad` shim; `wuben-c3-holster.scad` uses BOSL2's own `named_anchor()` via its `include <BOSL2/std.scad>`

**Deferred** (optional improvements, not bugs):
- None
