# Learnings

Discoveries, gotchas, and decisions recorded by the implementation agent across runs.

---

## T001 — Rectangularize kanix_plate

- `kanix_plate` already accepted `plate_w` + `plate_h` as separate params (no `plate_size`); the assert mentioned in the task description did not exist. All 6 non-square fixtures were already wired to `kanix_plate_from_presets` and rendered full hinged clips. Only stale documentation (comments, scad/CLAUDE.md Op 1 status) needed updating.

