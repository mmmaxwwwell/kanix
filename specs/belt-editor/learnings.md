# Learnings

Discoveries, gotchas, and decisions recorded by the implementation agent across runs.

---

## T001 — Rectangularize kanix_plate

- `kanix_plate` already accepted `plate_w` + `plate_h` as separate params (no `plate_size`); the assert mentioned in the task description did not exist. All 6 non-square fixtures were already wired to `kanix_plate_from_presets` and rendered full hinged clips. Only stale documentation (comments, scad/CLAUDE.md Op 1 status) needed updating.

## T002 — Migrate accessories off legacy presets

- `mounting_plate_default_thickness` (4) and `mounting_plate_default_screw_depth` (3) are defined in `mounting-plate.scad`, which accessories `use` (not `include`). `use` only imports modules/functions, so the constants are invisible. Use hardcoded numeric literals (4, 3) in accessory modules instead of referencing these variables.
- The wuben-c3-holster 3x3 fixture previously relied on `preset_get(preset, "screw_length")` returning 5 (from `kanix_preset_52x65`). After migration the default screw depth is 3, so `screw_hole_depth=5` must be passed explicitly in the fixture to preserve behavior.

