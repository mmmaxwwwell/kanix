# Tasks: Belt Editor

**Input**: Design documents from [specs/belt-editor/](.).
**Prerequisites**: spec.md, plan.md, research.md, data-model.md, workflows.md (all present).

**Approach**: Fix-validate loop. Each phase: build → test → lint → security scan → read `test-logs/` failures → fix code → re-run until green. Phased ordering: SCAD prereqs → test infra → data model → core editor lib → palette/plate UI → belt UI → persistence/undo → import/export/share → collision worker → a11y → E2E hardening.

**Format**: `[ID] [P?] [Story?] Description [FR-xxx] [SC-xxx] [needs: ...] [produces/consumes: IC-xxx]`
- `[P]`: parallelizable with other `[P]` tasks (different files, no shared singleton).
- `[Story]`: which spec.md user story (US-1..US-9) this task implements.
- `Done when:` line is the agent's stop signal.

**Non-Goals reminder**: See spec.md `## Non-Goals`. Do NOT implement cloud sync, 3D editor view, checkout integration, auto-arrange, multi-user collaboration, or URL-published persistent configs.

---

## Phase 1: SCAD prerequisites (PREREQ-1..4)

These BLOCK all editor work. The editor can't render correct geometry until plate fixtures are real (not stubs) and BOSL2 anchors exist on every model.

- [x] **T001** Rectangularize `kanix_plate` per PREREQ-1 / scad/CLAUDE.md Op 1. Modify `scad/lib/kanix-plate.scad` to accept `plate_w` + `plate_h` instead of `plate_size`. Update the 6 stubbed fixtures in `scad/plates/` to call `kanix_plate_from_presets(grid, belt)`. Delete `assert(plate_w == plate_h, …)`.
  - Done when: `openscad -o /tmp/check.stl scad/plates/kanix_plate_4x3_52x12.scad` succeeds and the output STL is a full hinged clip (not a placeholder); same for `3x2_38x5.3`, `4x2_38x5.3`, `2x3_52x6.5`, `2x3_52x12`, `4x3_52x6.5`. `scad/CLAUDE.md` plate matrix tables have ✓ for all 6 entries (no ⚠).

- [x] **T002** Migrate accessories off legacy presets per PREREQ-2 / scad/CLAUDE.md Op 2. For each accessory (`clicker_holder`, `wuben-c3-holster`, `carabiner_clip`, `belt_clip`, others surfaced by `grep -l kanix_preset_ scad/`): rename the accessory's primary module to take `kanix_grid_*`, rename render fixtures (use `git mv`) per the suffix map in scad/CLAUDE.md. When all done, delete `kanix_preset_38x4` and `kanix_preset_52x65` blocks from `scad/lib/presets.scad`.
  - Done when: `grep -rl kanix_preset_ scad/` returns empty; `bash scripts/test-scad.sh` passes; `scad/CLAUDE.md` Op 2 accessory table shows all accessories as "done".

- [x] **T003** Add BOSL2 named anchors per PREREQ-3 [FR-200]. Modify `scad/lib/mounting-plate.scad` and `scad/lib/kanix-plate.scad` to attach a named anchor at each bolt hole, naming them `bolt_<col>_<row>` (1-indexed, matching the convention in IC-001 and data-model.md HoleSpec.name). For BeltClip mounts, name belt-mount holes `belt_<n>`. Same for every accessory module with attachment-side bolts (carabiner_clip variants, holsters, etc.).
  - Done when: every editor-supported SCAD fixture, when processed by T009's extractor, produces a non-empty `HoleSpec[]` where every `name` matches the `bolt_<col>_<row>` or `belt_<n>` pattern.

- [x] **T004** [P] Add `belt_clip_4x2_38mm.scad` and `belt_clip_4x3_52x6.5.scad` (and `_52x12.scad`) per PREREQ-4. Author by analogy to the existing `belt_clip_3x2_38mm.scad` (after T002's rename).
  - Done when: the three new fixtures exist, render successfully via `openscad -o /tmp/check.stl <fixture>`, and `bash scripts/test-scad.sh` passes.

**Phase 1 checkpoint**: All SCAD prerequisites land. Plate and belt-clip fixtures for the editor's v1 grid set render real clips. Every fixture has BOSL2-named bolt anchors.

---

## Phase 2: Test infrastructure & CI gates

Set up Vitest, axe-core, size-limit, and the new CI gates before any feature work so the fix-validate loop can use them from Phase 3 onward.

- [x] **T005** Add Vitest to `site/package.json`. Install `vitest`, `@vitest/ui` (dev), `jsdom` (dev), `@vitest/coverage-v8` (dev). Create `site/vitest.config.ts` with jsdom env and project structure (`test/unit/**/*.test.ts`, `test/integration/**/*.test.ts`).
  - Done when: `cd site && npx vitest run --reporter=verbose` exits 0 with "No tests found" (no tests yet); `npm run test:unit` script added that invokes Vitest.

- [x] **T006** [P] Install `@axe-core/playwright` in `site/package.json` (devDep). Add `npm run test:a11y` script that runs Playwright with a tag-filter `@a11y`.
  - Done when: `cd site && npm run test:a11y` runs successfully with 0 tests; `import { AxeBuilder } from '@axe-core/playwright'` works in a Playwright test.

- [x] **T007** [P] Install `size-limit` + `@size-limit/preset-small-lib` (devDep). Create `site/size-limit.json` with two entries: core editor chunk (target ≤80KB gz) and collision lib chunk (target ≤250KB gz). Add `npm run size-check` script.
  - Done when: `cd site && npm run size-check` runs (will fail until bundles exist; that's OK — gate is configured).

- [x] **T008** Create `site/scripts/verify-holes.sh` per FR-203. Iterates every model referenced from `attachments.ts`, `plates.ts`, `belt-clips.ts`; asserts a `<model>.holes.json` exists and contains `anchors[]` with at least one entry. Exits non-zero on first failure with the offending filename.
  - Done when: `bash site/scripts/verify-holes.sh` runs (will fail until registries + extractor exist; expected at this phase); the script is invokable from CI.

- [x] **T009** Implement SCAD hole extractor per FR-201, FR-202, FR-204 [produces: IC-001]. Create `scad/extract-holes.sh` that, for each `.scad` model referenced from the registries, shells out to `openscad --export-format=csg <model>.scad`, then invokes `site/scripts/parse-csg.mjs` (also new) to parse the CSG output for BOSL2 `named_anchor()` calls and emit `<model>.holes.json` **next to the source `.scad` file** (e.g. `scad/dump-bag-mount.holes.json` next to `scad/dump-bag-mount.scad`) with the schema in IC-001. Wire the extractor into `npm run render` so `.holes.json` files are produced alongside `.stl` files.
  - Done when: running `cd site && npm run render` produces a non-empty `<model>.holes.json` next to every registered `.scad` source (in `scad/` for accessories, in `scad/plates/` for plates); the JSON schema matches IC-001 (model + anchors[] with name/x/y/z/normal/boltSize).

- [x] **T010** Update `.gitignore` to include `site/test-logs/` and `site/.size-snapshot.json` if applicable. Ensure `.holes.json` files (in `scad/` and `scad/plates/`) ARE committed — they're inputs to the build, not generated artifacts of the dev environment.
  - Done when: `.gitignore` updated; `git status` after `npm run render` shows `scad/**/*.holes.json` files as tracked changes (committable, NOT ignored).

**Phase 2 checkpoint**: Test infrastructure ready. Hole extractor produces JSON sidecars. CI gates configured (will pass once feature code lands).

---

## Phase 3: Data model migration (FR-100, FR-900 series)

Migrate `modules.ts` → `attachments.ts` and `loadouts.ts` → emits Belt records. Create new `plates.ts` and `belt-clips.ts` registries.

- [x] **T011** Create `site/src/lib/editor/types.ts` exporting every type from data-model.md: `HoleSpec`, `AttachmentVariant`, `Attachment`, `AttachmentCategory`, `Plate`, `BeltClip`, `Mount`, `AttachmentPlacement`, `Module`, `SingleSlot`, `GroupSlot`, `Slot`, `Belt`, `ExportBundle`, `ImportSelection`. Use `interface` for object shapes and `type` for unions [FR-100, FR-101, FR-102, FR-103, FR-104, FR-105, FR-106, FR-107, FR-108, FR-109, FR-110, FR-111, FR-112].
  - Done when: `tsc --noEmit` passes; every type in data-model.md is exported; no `any` types.

- [x] **T012** Migrate `site/src/data/modules.ts` → `site/src/data/attachments.ts` per FR-901, FR-903. Rename `Module` → `Attachment`, `ComingSoonModule` → `ComingSoonAttachment`. Add `category` field to every entry per FR-301 (assign from current names + manual review; default to `'other'` and flag entries needing review with a TODO comment). Update EVERY call site in the codebase that imports from `modules.ts` (grep first; update imports + type names). **Public URLs MUST remain stable per FR-903**: `/modules/<slug>/`, `/coming-soon/<slug>/` continue to resolve — only the internal type names and source file paths change.
  - Done when: `modules.ts` no longer exists (`git rm`); `attachments.ts` exists; `tsc --noEmit` passes across `site/`; `cd site && npm run build` succeeds.

- [x] **T013** Create `site/src/data/plates.ts` registry per FR-104, FR-154, FR-904. One entry per editor-supported plate grid × thickness: `3x2_38x5.3`, `4x2_38x5.3`, `3x3_52x6.5`, `3x3_52x12`, `4x3_52x6.5`, `4x3_52x12`. Each entry references its SCAD file and STL file; the `holes` and `beltMountHoles` arrays are inlined at build time from `<model>.holes.json` via a small build helper (`site/src/lib/build/load-holes.ts`). Deprecated `2x2`, `2x3` grids per FR-904 are explicitly NOT registered (SCAD files remain on disk but no editor reference).
  - Done when: `plates.ts` exports a `plates: Plate[]` with 6 entries; `tsc --noEmit` passes; `npm run build` produces correct inlined holes arrays.

- [x] **T014** [P] Create `site/src/data/belt-clips.ts` registry per FR-105, FR-154. One entry per editor-supported belt-clip grid: `3x2_38`, `4x2_38`, `3x3_52`, `4x3_52`. Same inlining pattern as T013.
  - Done when: `belt-clips.ts` exports `beltClips: BeltClip[]` with 4 entries; `npm run build` succeeds.

- [x] **T015** Implement legacy Loadout → Belt migrator per FR-900, FR-902. Create `site/scripts/regen-loadouts.mjs` that reads `loadouts.md` (the authoring source) and the existing `loadouts.ts`, and emits a new `loadouts.ts` that exports `belts: Belt[]`. Apply the field mapping in FR-902 exactly. Synthesize Module IDs as `mod-<beltSlug>-<index>`.
  - Done when: running `node site/scripts/regen-loadouts.mjs` produces a new `loadouts.ts` where every existing Loadout entry has an equivalent Belt; `tsc --noEmit` passes; `npm run build` succeeds; existing loadout pages render visually equivalent content (manual smoke test).

- [x] **T016** [P] [SC-001] Vitest unit tests for types module: schema invariants per data-model.md (e.g. Module.attachments.length >= 1 enforced via valibot at runtime).
  - Done when: `npm run test:unit` passes with tests for every invariant in data-model.md's "Validation rules" table.

- [x] **T017** [SC-011] Vitest integration test: load the pre-migration `loadouts.ts` snapshot (committed to `test/fixtures/legacy-loadouts-golden.json`), run the migrator, assert every entry becomes an equivalent Belt (same modules at same angles, same variants, same groups).
  - Done when: `npm run test:integration -- migration.test.ts` passes for every preset.

**Phase 3 checkpoint**: Data model migrated. Existing loadout pages still render (they now consume Belt instead of Loadout). Type system + invariants tested.

---

## Phase 4: Core editor lib (no UI yet)

Pure TypeScript: snap math, hardware list, print list, BOM, action algebra, persistence, migrations, share URL encoding/decoding, valibot schemas.

- [x] **T018** Install Preact + signals + dnd-kit + valibot per plan R1-R4. Add to `site/package.json`: `preact`, `@preact/signals`, `@dnd-kit/core`, `valibot`. Configure `@astrojs/preact` integration in `astro.config.mjs`.
  - Done when: `npm install` succeeds; `astro.config.mjs` registers the Preact integration; a trivial `*.tsx` file under `src/components/editor/` compiles.

- [x] **T019** Implement `site/src/lib/editor/snap.ts` per FR-250 (≥2 bolt alignment, ±0.5mm tolerance). Pure function: `(attachment: Attachment, variant: AttachmentVariant | null, mount: Mount, originCell, rotation) => SnapResult`. Includes coordinate transforms (rotation about anchor hole; grid → mm conversion).
  - Done when: unit tests in `test/unit/snap.test.ts` pass: known 2-hole attachment at every cardinal rotation produces correct aligned/unaligned hole sets within tolerance; deliberately misaligned placement returns ≥2 unaligned.

- [x] **T020** [SC-003] Vitest + OpenSCAD subprocess round-trip test in `test/integration/scad-round-trip.test.ts`. For every Attachment in `attachments.ts`, for every cardinal rotation, render the placement in OpenSCAD (compose plate + attachment in declared transform), then compare the computed bolt-hole world coordinates against the OpenSCAD-rendered geometry to within ±0.5mm.
  - Done when: test passes for every Attachment; new attachments without anchors fail the test (forcing PREREQ-3 to be honored).

- [x] **T021** Implement `site/src/lib/editor/hardware-list.ts` per FR-702, FR-703. Takes a Belt; returns a rolled-up table `{ boltSize: string, lengthMm: number, used: number, unused: number, total: number }[]`. For each Module: count in-use (≥2-bolt-aligned) and unused mount holes; for each Slot: add belt-mount bolts. Group slots use worst-case (max-bolts) candidate per FR-703. Bolt-length defaults from the FR-702 table.
  - Done when: unit tests pass with hand-authored fixture Belt; output matches expected per FR-702 examples.

- [x] **T022** [P] Implement `site/src/lib/editor/print-list.ts` per FR-700, FR-453 and `bom.ts` per FR-701, FR-454. Both consume Belt; both roll up by STL filename / Product url respectively. Group slots emit all candidates under one header (FR-453, FR-454). Both generators are also consumed by the SSG render path per FR-704 (single shared implementation; no duplicate logic between editor and Astro page).
  - Done when: unit tests pass; group slots correctly emit all candidates; the same generator produces identical output whether called from the editor or from the Astro page (verified by snapshot test).

- [x] **T023** Implement `site/src/lib/editor/actions.ts` per FR-800 series — the action algebra. Define `Action` discriminated union per FR-802; each variant implements `apply(state) => state` and `invert(state) => Action`. Include: placeAttachment, removeAttachment, rotateAttachment, swapVariant, moveAttachment, addModule, removeModule, placeSlot, removeSlot, changeSlotAngle, createGroup, dissolveGroup.
  - Done when: unit tests pass: round-trip every action through `apply` then via the inverted action through `apply` again; final state byte-equals starting state.

- [x] **T024** [SC-010] Vitest unit test: 50-step random action sequence (seeded RNG) applied forward, then undone via inverse chain, then redone — final state byte-equals direct application.
  - Done when: `test/unit/undo-redo.test.ts` passes for 100+ seeded runs.

- [x] **T025** Implement `site/src/lib/editor/persistence.ts` per FR-500, FR-501, FR-505 [produces: IC-002]. `KV<T>` wrapper around localStorage with try/catch on read/write, typed errors (`StorageError`).
  - Done when: unit tests pass: read of corrupted JSON returns null + logs warning; write that exceeds quota throws StorageError; safe-mode disables writes entirely.

- [x] **T026** Implement `site/src/lib/editor/store.ts` — top-level `EditorStore` class exposing signals for state [FR-502, FR-503]. Subscribes to action dispatches; updates signals reactively; orchestrates persistence (debounced save on every action via configurable autosave; manual save commits immediately). System-supplied presets MUST be available without any localStorage entry (loaded from bundled `loadouts.ts` at init time, per FR-502). System Modules are derived from bundled Belt presets — any Module referenced by a bundled Belt is in the library as read-only.
  - Done when: integration test creates a store, dispatches actions, asserts signal updates fire; reload-from-localStorage path restores last saved state; first-load (empty localStorage) renders bundled presets.

- [x] **T027** Implement migration framework in `site/src/lib/migrations/index.ts` per FR-554, FR-555. Registry: `Record<number, (bundle: unknown) => unknown>`. Export `migrate(bundle): ExportBundle` that walks the chain; throws `MigrationError` if a version has no migrator. Initial state: empty MIGRATIONS map (current version is 1, no migrations needed). Bundles with `schemaVersion > CURRENT` are refused per FR-555.
  - Done when: unit test passes: bundle with `schemaVersion: 1` round-trips; bundle with `schemaVersion: 2` throws MigrationError (since 2 isn't defined yet, simulates the FR-555 "newer version" rejection).

- [x] **T028** [P] Implement `site/src/lib/share/encode.ts` and `decode.ts` per FR-601, FR-604 [produces: IC-004]. Encode: `JSON.stringify` → `CompressionStream('gzip')` → `base64url`. Decode: reverse + valibot validate. Max 8KB encoded; throws `EncodingError` if exceeded.
  - Done when: unit tests pass: round-trip preserves data; bit-flipped payload throws EncodingError; >8KB payload throws sized error.

- [x] **T029** Define valibot schemas for `Attachment`, `Module`, `Belt`, `ExportBundle` in `site/src/lib/editor/schemas.ts`. Includes the security limits from spec Enterprise Infrastructure: max string length per field 1KB; max bundle size after decompression 256KB.
  - Done when: unit tests pass: valid bundles parse; oversized strings reject; over-quota bundles reject.

**Phase 4 checkpoint**: Editor core compiles and is unit-tested. No UI yet — every public API has a test. SC-003 and SC-010 land here.

---

## Phase 5: Palette + Plate Editor UI (US-3, FR-300, FR-330, FR-350 series)

- [x] **T030** [US-3, US-2] Implement `site/src/components/editor/Palette.tsx` per FR-300, FR-301, FR-751. ARIA `role="listbox"` of `role="option"` children (FR-751); options grouped by category (FR-301). Searchable filter input. Each AttachmentVariant is its own option (FR-300). Uses `useSignal` for filter state.
  - Done when: unit tests pass: rendering with empty/full attachment set; keyboard navigation between options (Tab/arrow keys); filter input narrows visible options.

- [x] **T031** [US-3] Implement `site/src/components/editor/PlateEditor.tsx` per FR-302, FR-303, FR-304, FR-305, FR-350, FR-351, FR-352, FR-752. Renders a Mount's grid as ARIA `role="grid"` with `role="gridcell"` cells (FR-752). Shows bolt-hole circles per Mount hole (FR-350). Wires dnd-kit `useDroppable` per cell with sensors for mouse (FR-302), touch with 400ms long-press (FR-303), and keyboard (FR-304). Hit targets are ≥44×44 CSS pixels (FR-305). On drag-over, computes live alignment preview (green/red dots per FR-251, FR-351). On drop, dispatches `placeAttachment` action; placement is added to `Module.attachments[]` with declared rotation (FR-352).
  - Done when: integration test (Vitest + jsdom) passes: mounting the component, simulating a drag from a palette item to a cell, asserting the action was dispatched.

- [x] **T032** [US-3] Implement attachment rotation/removal/variant-swap UI: `R` key rotates focused attachment per FR-353; Delete/Backspace removes per FR-354; click opens a per-placement edit panel with variant dropdown per FR-355. Hardware list updates live (FR-356).
  - Done when: integration test passes for each interaction.

- [x] **T033** [US-3] Implement `site/src/components/editor/Gallery.tsx` for `/belt-editor/`. Lists bundled Belt presets + user-saved Modules + user-saved Belts (FR-330). "New Module" button per FR-332 opens a dialog (Mount kind + grid + thickness picker, compatibility-filtered per FR-150, FR-151, FR-152). "New Belt" button per FR-331.
  - Done when: integration test passes for opening each dialog and creating fresh entries.

- [x] **T034** [US-3] Implement Save Module + Save Belt + Delete actions per FR-333, FR-334, FR-335. Re-open / edit-in-place existing entries per FR-336 (bundled preset edit creates a `<name> (copy)` user entry).
  - Done when: integration test passes; localStorage `kanix.modules.v1` / `kanix.belts.v1` reflect the saved entries.

- [x] **T035** [P] [US-3] Astro route `site/src/pages/belt-editor/index.astro` and `site/src/pages/belt-editor/new.astro`. Routes render the Gallery / new-entry editor with `client:load` directives.
  - Done when: navigating to `/belt-editor/` in `npm run dev` shows the gallery; refreshing preserves URL-encoded selections.

**Phase 5 checkpoint**: User can author Modules in isolation. US-3 complete.

---

## Phase 6: Belt editor UI (US-4, FR-400 series, FR-450 series)

- [x] **T036** [US-4] Implement `site/src/components/editor/BeltEditor.tsx` per FR-400, FR-753. Top-down belt canvas SVG with angle scale (FR-400); reuses the existing PCB-trace style from `BeltLayoutPanel.astro`. Renders each Slot as a positioned Module thumbnail at its angle. Placed slots expose ARIA `role="button"` with accessible name `"<Module name> at <angle>°"` per FR-753; arrow-key navigation walks slots in angular order.
  - Done when: integration test renders a Belt with 3 slots at angles 0°, 90°, 270°; visual snapshot matches expected.

- [x] **T037** [US-4] Implement Module library panel on the belt editor per FR-153, FR-401. Drag handle per Module; drag-and-drop to belt via dnd-kit `useDraggable` + canvas-level `useDroppable`. On drop, prompts for angle (numeric input + visual snap) per FR-402. Enforce mount↔belt compatibility per FR-153: any Module whose `mount.beltWidth` differs from the current Belt's `width` is rejected on drop with a clear error citing the mismatch (FR-150, FR-151, FR-152 form the compat matrix).
  - Done when: integration test: drag a Module from the library, drop at 90°, assert the slot exists at that angle.

- [x] **T038** [US-4] Implement slot angle adjustment (drag along belt or type exact value, FR-403), slot removal (FR-404), and live hardware total (FR-405).
  - Done when: integration tests pass for each interaction.

- [x] **T039** [US-9] Implement "Pick One Of" group creation per FR-450, FR-451, FR-452, FR-455. Multi-select 2+ Modules from library → "Group as alternatives" action (FR-451) → enter label + angle → GroupSlot stored per FR-450 → rendered as a single visual slot showing first candidate with "pick 1 of N" badge per FR-452. Hardware list rollup for group slots uses worst-case (max-bolts) candidate per FR-455. (Print/BOM emission per FR-453/454 is implemented in T022.)
  - Done when: integration test: create group, assert GroupSlot in editor state; print list emits both candidates as alternatives; hardware list uses worst-case bolt count.

- [x] **T040** [US-2, US-4] [FR-650, FR-651, FR-652, FR-653, FR-704] Refactor existing `site/src/components/BeltLayoutPanel.astro` to consume `Belt` (not `Loadout`). The static SSG render stays in this Astro component (FR-650); an `EditorIsland.tsx` hydrates in place over it with `client:idle` (or `client:load` if `?config=` is present, per R11) — no layout shift (FR-651). The same component without a hydration directive is the read-only embed mode (FR-652). When JS fails, the static view stays functional (FR-653). The Astro page calls the SAME print-list / BOM / hardware-list generators from T021 and T022 — no duplicate logic between editor render and SSG render (FR-704).
  - Done when: loadout pages render statically (verifiable via curl with JS disabled — W-ANON-1 passes) AND editor hydrates over them with no layout shift; existing visual style preserved; rendering the same component without `client:*` produces an embed-mode page with no editor JS fetched (W-AUTHOR-1 setup).

**Phase 6 checkpoint**: User can author Belts. US-2, US-4 complete (modulo lazy collision validation, deferred to Phase 8).

---

## Phase 7: Persistence + undo/redo (FR-500 series, FR-800 series)

- [x] **T041** Wire `EditorStore` to persistence (T025). Autosave on every action with a 500ms debounce; explicit Save commits immediately. Preset-override resolution per FR-503 (localStorage wins over bundled when slugs match).
  - Done when: integration test: edit → wait 500ms → reload → state restored; manual save commits within 50ms.

- [x] **T042** Implement "Reset to Original" per FR-504. Confirmation dialog; on confirm, remove localStorage entry; reload renders bundled default.
  - Done when: W-USER-8 e2e test (Phase 11) passes.

- [x] **T043** Wire keyboard shortcuts for undo/redo per FR-801. Global handler at the editor root: Ctrl-Z / Cmd-Z → undo; Ctrl-Shift-Z / Cmd-Shift-Z → redo. On-screen buttons mirror.
  - Done when: integration test: dispatch 3 actions, press Ctrl-Z 3 times, assert state matches initial; redo restores final state.

- [x] **T044** Surface destructive-operation confirmations per FR-803. Reset to Original / Save / Import / Delete / Clear localStorage each prompt; none push to undo stack.
  - Done when: integration test: each destructive action shows confirm dialog; cancel preserves state; confirm commits.

**Phase 7 checkpoint**: Edits persist; undo/redo works. US-8 and SC-010 fully covered.

---

## Phase 8: Import/Export + Share URL (US-5, US-6, FR-550 series, FR-600 series)

- [x] **T045** [US-5] Implement `site/src/components/editor/ImportExportDialog.tsx` per FR-550, FR-551 [produces: IC-004]. Per-entry checkbox UI (one section for Modules, one for Belts); export produces JSON file download in the wire format defined by IC-004 (content-type application/json, suggested filename `kanix-belt-<slug>-<date>.json`).
  - Done when: integration test: with N saved entries, export with subset checked produces a JSON file matching ExportBundle shape with only the selected entries.

- [x] **T046** [US-5] Implement import flow per FR-552, FR-553, FR-554, FR-555, FR-556 [consumes: IC-004]. File picker → parse JSON per IC-004 → valibot validate → display per-entry checkboxes with conflict UI (Replace/Skip/Save-as-new). Per-entry failure does not abort rest.
  - Done when: integration test: import valid file with mix of new/conflicting entries; user resolves; resulting localStorage matches expected.

- [x] **T047** [US-6] Implement `site/src/components/editor/ShareLinkDialog.tsx` per FR-600..FR-605. Generates URL via encode.ts; 8KB cap (FR-602) disables button with tooltip when exceeded; warning text per FR-605.
  - Done when: integration test: dialog opens, URL is in expected shape; oversized config disables button.

- [x] **T048** [US-6] Implement URL hydration [consumes: IC-004]: on page load, if `?config=` present, decode via decode.ts; render in editor with prompt to save per FR-603. Corruption: banner + "Clear" action per FR-604.
  - Done when: integration test: load page with `?config=<known-good>`, assert state matches; load with bit-flipped, assert corruption banner.

- [x] **T049** [SC-005] [P] Vitest integration: full export → import round-trip. Save 2 Modules + 1 Belt → export with all checked → clear → import → assert deep-equal restoration. Then export with selective checkboxes → import → assert only selected entries restore.
  - Done when: test passes.

- [x] **T050** [SC-006] [P] Vitest integration: share URL round-trip. Encode a Belt → URL string → decode → assert deep-equal. Tampered URL → throws EncodingError. Oversized payload → encode refuses.
  - Done when: test passes.

**Phase 8 checkpoint**: Bundle import/export works; share URLs work. US-5, US-6, SC-005, SC-006 complete.

---

## Phase 9: Collision worker (FR-280 series, SC-014)

Lazy-loaded chunk. Editor remains usable without it.

- [x] **T051** Implement `site/src/lib/collision/worker.ts` — the Web Worker entry [FR-280, FR-284, FR-285]. Imports Three.js + three-mesh-bvh + STLLoader from the existing three.js install. Accepts `{ type: 'check', id, pairs }` messages per IC-003; for each pair, fetches the STLs (with in-worker cache), builds `MeshBVH` once per geometry, applies transforms, runs intersectsGeometry, returns `{ type: 'result', id, collisions, indeterminate }` with bbox per FR-284. Async per FR-285; 5s timeout per pair → indeterminate.
  - Done when: SC-014 test passes — a SCAD-overlapping pair reports collision; a non-overlapping pair reports none.

- [x] **T052** Install `three-mesh-bvh` (`npm install three-mesh-bvh`). Verify it tree-shakes into the worker chunk only (not the core editor chunk).
  - Done when: `npm run build && npm run size-check`: core editor chunk does NOT contain three-mesh-bvh symbols (verify via Vite's chunks report); worker chunk does.

- [x] **T053** Implement `site/src/lib/collision/lazy-loader.ts` per FR-281. Wraps `new Worker(new URL('./worker.ts', import.meta.url))` in a lazy promise; exposes `validateCollisions(belt): Promise<Result>`.
  - Done when: integration test: first call triggers worker fetch (verifiable via network mock); subsequent calls reuse the same worker.

- [x] **T054** Wire collision lib into Save flow per FR-252, FR-253, FR-282. A Module is valid for save iff every placement passes the snap rule (FR-250) AND the collision worker reports no overlaps (FR-280). When user clicks Save: if lib loaded → run validation inline; if not loaded → show "Loading collision validator…" toast; on completion, dispatch validation (FR-282 (a) default). User can opt into "save without validation" per FR-282 (b); Module gets `validatedCollisions: false`. Block save of an invalid Module with a clear error citing the offending placement(s) per FR-253.
  - Done when: integration test: first Save triggers lazy load; subsequent Saves reuse loaded lib; "save anyway" path marks the entry correctly.

- [x] **T055** [P] Implement "Validate now" action on gallery entries per FR-283. Marks entries with `validatedCollisions: false` visibly; "Validate now" re-runs the worker and updates the flag.
  - Done when: integration test passes.

- [x] **T056** Implement worker timeout per FR-285 (5s per pair). Pair times out → "indeterminate" report; placement allowed with warning.
  - Done when: unit test: mock a slow geometry; assert timeout fires; result includes the pair in `indeterminate`.

- [x] **T057** [SC-014] Author SCAD fixtures `test/fixtures/overlap.scad` (intentional intersect) and `test/fixtures/no-overlap.scad`. Vitest integration test exercises the worker with the corresponding STLs.
  - Done when: test passes; overlap → collision; no-overlap → none.

**Phase 9 checkpoint**: Collision detection works. SC-014 lands. Core editor bundle size unaffected (collision lib is lazy).

---

## Phase 10: A11y polish (FR-750 series, SC-009)

- [x] **T058** Audit every editor component for WCAG 2.1 AA per FR-750..FR-756. Fix focus order (FR-756), add aria-live announcements on every placement / rotation / validation event (FR-754 with exact example strings from the spec), ensure shape+color distinction on aligned/unaligned holes (FR-755).
  - Done when: visual review confirms aria-live announcements fire; keyboard-only walkthrough of W-USER-3 succeeds.

- [x] **T059** [SC-009] Wire axe-core scan into Playwright per W-DEV-5. Scan every editor route (`/loadouts/<slug>/` for every preset + `/belt-editor/` + `/belt-editor/new/`). CI gate: 0 serious + 0 critical.
  - Done when: `npm run test:a11y` passes; CI gate added to `.github/workflows/test.yml`.

**Phase 10 checkpoint**: A11y target met. SC-009 lands.

---

## Phase 11: E2E hardening (one task per workflow)

Each task implements the workflow exactly as scripted in workflows.md. Task description references the workflow ID; the workflow file is the spec.

- [x] **T060** [P] Implement E2E for W-DEV-1 per workflows.md. `npm run dev` produces working editor; HMR works.
  - Done when: Playwright test `--grep W-DEV-1` passes.

- [x] **T061** [P] Implement E2E for W-DEV-2, W-DEV-3, W-DEV-4, W-DEV-5, W-DEV-6, W-DEV-7, W-DEV-8 (one Playwright test case per workflow, grouped under `test/e2e/dev/*.spec.ts`). Each workflow becomes one test case; the test's name includes the workflow id so `--grep "W-DEV-N"` selects it.
  - Done when: `npm run test:e2e -- --grep "W-DEV-"` passes (7 tests, one per workflow id W-DEV-2 through W-DEV-8); individual `--grep "W-DEV-3"` (and every other id) selects exactly one test.

- [x] **T062** [P] Implement E2E for W-SYS-1, W-SYS-2, W-SYS-3, W-SYS-4 (one Playwright test case per workflow, grouped under `test/e2e/sys/*.spec.ts`).
  - Done when: `npm run test:e2e -- --grep "W-SYS-"` passes (4 tests, one per workflow id W-SYS-1 through W-SYS-4); individual `--grep "W-SYS-3"` (and every other id) selects exactly one test.

- [x] **T063** [P] [US-1, SC-007] Implement E2E for W-ANON-1, W-ANON-2, W-ANON-3 (JS-disabled / crawler).
  - Done when: `npm run test:e2e -- --grep "W-ANON-"` passes (3 tests).

- [x] **T064** [US-2, SC-004, SC-012] Implement E2E for W-USER-1 (hydrate + edit + save + reload). Includes hydration perf measurement per SC-012 using CDP perf trace.
  - Done when: Playwright test `--grep W-USER-1` passes; hydration <500ms in CI.

- [x] **T065** [US-2] Implement E2E for W-USER-2 (touch drag on phone emulation).
  - Done when: `npm run test:e2e:mobile -- --grep W-USER-2` passes.

- [x] **T066** [US-2] Implement E2E for W-USER-3 (keyboard-only).
  - Done when: Playwright test passes.

- [x] **T067** [US-3] Implement E2E for W-USER-4 (create Module from scratch).
  - Done when: Playwright test passes.

- [x] **T068** [US-4] Implement E2E for W-USER-5 (compose Belt).
  - Done when: Playwright test passes.

- [x] **T069** [US-5, SC-005] Implement E2E for W-USER-6 (export + import round-trip).
  - Done when: Playwright test passes.

- [x] **T070** [US-6, SC-006] Implement E2E for W-USER-7 (share URL round-trip).
  - Done when: Playwright test passes.

- [x] **T071** [US-8] Implement E2E for W-USER-8 (reset preset).
  - Done when: Playwright test passes.

- [x] **T072** [US-9] Implement E2E for W-USER-9 ("pick one of" group).
  - Done when: Playwright test passes.

- [x] **T073** [SC-010] Implement E2E for W-USER-10 (undo/redo sequence).
  - Done when: Playwright test passes.

- [x] **T074** [SC-003] Implement E2E for W-USER-11 (snap math rejection).
  - Done when: Playwright test passes.

- [x] **T075** [SC-014] Implement E2E for W-USER-12 (collision detection blocks save).
  - Done when: Playwright test passes.

- [x] **T076** [SC-009] Implement E2E for W-USER-13 (axe scan); covered by T059's `test:a11y` script. This task wires it into the workflow-tagged suite.
  - Done when: `npm run test:e2e -- --grep W-USER-13` runs the axe scan.

- [x] **T077** Implement E2E for W-USER-14 (hardware list live update).
  - Done when: Playwright test passes.

- [x] **T078** [SC-011] Implement E2E for W-USER-15 (migration golden snapshot).
  - Done when: Playwright test passes for every preset.

- [x] **T079** [SC-012] Implement E2E for W-USER-16 (hydration perf budget). Covered by T064's CDP measurement; this is a no-op confirmation task.
  - Done when: T064 includes the explicit budget assertion.

- [x] **T080** Implement E2E for W-USER-17 (localStorage corruption recovery).
  - Done when: Playwright test passes.

- [x] **T081** [US-7, SC-008] Implement E2E for W-AUTHOR-1, W-AUTHOR-2 (read-only embed).
  - Done when: Playwright tests pass; W-AUTHOR-1's network-request filter confirms zero editor JS chunk fetched.

- [x] **T082** Declare `test:e2e` script in `site/package.json` if not already (it is, but audit; ensure it picks up all workflow tests).
  - Done when: `cd site && npm run test:e2e` runs every workflow test.

- [x] **T083** [SC-013] Wire `npm run size-check` into CI as a gate.
  - Done when: `.github/workflows/test.yml` runs `npm run size-check` and fails the job on budget breach.

- [x] **T084** [SC-002] Wire `bash scripts/verify-holes.sh` into CI as a gate.
  - Done when: CI workflow runs verify-holes; fails on missing/empty `.holes.json`.

- [x] **T085** [SC-003] Wire `npm run test:scad-round-trip` into CI as a gate.
  - Done when: CI workflow runs the round-trip test; fails on any mismatch.

- [x] **T086** Author and ship `npm run pre-pr` per plan Pre-PR gate. Runs typecheck → lint → test:unit → test:scad-round-trip → verify-holes → build → test:e2e → size-check in sequence.
  - Done when: `cd site && npm run pre-pr` runs and exits 0 on a green branch.

**Phase 11 checkpoint**: Every workflow has a passing E2E. Every SC is bound to at least one test that gates CI.

---

## Phase 12: Polish, docs, and release prep

- [x] **T087** Update [README.md](../../README.md) with belt-editor features and link to `/belt-editor/`.
  - Done when: README has a new "Interactive Belt Editor" section; links to the gallery work.

- [x] **T088** Update [CLAUDE.md](../../CLAUDE.md) with editor-relevant agent guidance (e.g. "When adding a new attachment: 1) author SCAD with BOSL2 anchors, 2) add entry to attachments.ts, 3) run npm run render, 4) editor picks it up automatically"). Replace the "Loadouts: edit the markdown, not the TypeScript" section with the new authoring instructions (loadouts.md still the source; new schema documented).
  - Done when: CLAUDE.md reflects the new model; the existing "Loadouts: edit the markdown" section is updated for the new shape.

- [x] **T089** [P] Update [loadouts.md](../../loadouts.md) "Instructions for Claude" section to emit Belt + Module records per the new schema (instead of LoadoutModule).
  - Done when: a Claude agent reading loadouts.md can regenerate `loadouts.ts` to the new shape without losing fidelity.

- [x] **T090** Visual-regression smoke test: load every preset before + after editor work; compare screenshots; flag pixel diffs >5%.
  - Done when: smoke test passes (or any diffs explained in PR description).

- [x] **T091** Final pre-PR run of every CI gate; fix any non-passing.
  - Done when: `npm run pre-pr` exits 0; CI dashboard green on the PR branch.

---

## Phase 13: Proof-discipline retrofit (post-mortem of T367)

**Goal**: Make every gate in this repo emit and consume proof artifacts conforming to `agent-framework/.claude/skills/spec-kit/reference/proof-discipline.md`. Wire this project to the hardened wrappers the framework now provides. End state: every gated step on this repo can be re-derived from disk; no step can pass with `executed: 0` or no proof artifact.

**Context**: The May 22 incident shipped `/loadouts/pro/` going blank one second after load because the pre-PR gate reported "all gates pass" while running zero E2E tests (`site/scripts/run-e2e.sh` had `exit 0` when services unreachable). See [silent-failure-audit.md](silent-failure-audit.md) for the full audit and [remediation-phases-prompt.md](remediation-phases-prompt.md) for the driving narrative.

- [x] **T401** Wire `site/scripts/run-e2e.sh` and `site/scripts/run-a11y.sh` into the pre-PR gate via `npm run pre-pr` (script-level work is already done — this task verifies the integration). Run `cd site && npm run pre-pr` from a clean state; confirm `test-logs/pre-pr/summary.json` is emitted with one entry per step and a top-level `overall: "pass"` or `overall: "fail"`. Confirm each step entry has `status`, `proof_path` (where applicable), and `proof_ok`.
  - Done when: `cd site && node scripts/pre-pr-proof.mjs` prints a non-empty per-step table after a clean run; `test-logs/pre-pr/summary.json` exists with the schema above.

- [x] **T402** Audit every shell wrapper in `site/scripts/` and `scripts/` that's invoked from a gated context (anything called by `pre-pr`, `ci-local.sh`, or a CI workflow `run:` step that decides pass/fail). For each, confirm the script emits a proof artifact at a predictable path with `status` + `executed` + `reason_if_zero` fields. Where missing, add it. Reference: [silent-failure-audit.md](silent-failure-audit.md) for the classification of every `exit 0` / `|| true` already done.
  - Done when: `bash scripts/ci-local.sh --json` outputs a summary listing every job with its proof artifact path; every gated wrapper writes a JSON proof artifact under `test-logs/<scope>/`.

- [x] **T403** Add `site/test-logs/.gitignore` (if not already present) that ignores generated artifacts but keeps the directory committed (`!.gitkeep`). Also verify root `test-logs/` has the same treatment.
  - Done when: `git status` after `cd site && npm run pre-pr` shows no untracked test-log files; `test-logs/.gitkeep` is tracked in both locations.

- [x] **T404** Add a CI workflow step (in `.github/workflows/e2e.yml` and any other workflow that runs gates) that, after the test step, fails the job if `test-logs/e2e/run-summary.json` shows `executed: 0` or `status != "pass"`. Use `jq` to parse — keep the step short. Simulate a CI shell locally to verify: delete `site/dist/`, run e2e via the workflow's exact commands, confirm the verify step fails with a clear "executed: 0" message.
  - Done when: the new verify step is present in every gate-running workflow; a deliberately-broken local simulation fails the verify step with an `executed: 0` message; CI passes on the fixed branch.

- [x] **T405** [P] Update [CLAUDE.md](../../CLAUDE.md) § "Run `scripts/ci-local.sh` before pushing" with one paragraph naming the proof-artifact rule, pointing at [silent-failure-audit.md](silent-failure-audit.md), and stating that any new wrapper in this repo MUST emit a proof artifact. Keep it short — the rule needs to fit in cache and be linkable, not be a tutorial.
  - Done when: the section is updated; word count of the new paragraph ≤ 80 words; both file links resolve.

- [x] **T406** [P] Update top-level [CLAUDE.md](../../CLAUDE.md) to add a section after the loadouts section: `## No silent skips. Ever.` with the rule: a gate that returns 0 with `executed: 0` is a failure that MUST be treated as a bug, not a feature. Reference `proof-discipline.md` and [silent-failure-audit.md](silent-failure-audit.md).
  - Done when: the new section exists in CLAUDE.md after the loadouts section; rule text matches the prompt verbatim; both references link out.

**Phase 13 checkpoint**: every gate in the repo emits a proof artifact; `npm run pre-pr` and `scripts/ci-local.sh` both refuse to pass with `executed: 0`; CLAUDE.md documents the rule.

---

## Phase 14: Fix the hydration bug and close the coverage gap

**Goal**: Fix the user-visible defect on `/loadouts/pro/` (and any other preset route exhibiting the same blanking behavior). Close the test-coverage gaps that allowed this defect to ship, with code rather than promises.

**Protocol notes**:
- T410 requires reproducing the bug before fixing it. If the bug does NOT reproduce locally against a production build, write `BLOCKED.md` with the negative result and STOP. Do not invent a hypothetical fix.
- T414/T415/T416 are `[P]` because they touch different test files. T412 (the fix) and T413 (the latent useEffect fix) both edit `EditorIsland.tsx`, so they are serial — T412 first.
- Tests added MUST assert observable behavior (DOM state, screenshot pixel content), not internal implementation details. The May 22 bug shipped specifically because tests asserted on `[data-editor-hydrated]` (an implementation detail) instead of "the page is still visible 2 seconds later" (a user observation). See [remediation-phases-prompt.md](remediation-phases-prompt.md) "On test quality."
- Do NOT touch the `Loadout` / `Belt`+`Module` data shapes in `site/src/data/loadouts.ts`. The fix is in the editor component layer, not the data layer.

- [x] **T410** Reproduce the bug. Run `cd site && npm run build && npm run preview`, open `http://localhost:4321/kanix/loadouts/pro/` in headed Chromium with devtools open. Confirm the page renders for ~1 second then goes blank; confirm the console contains `Invalid type passed to createElement(): [object Object]` (or a Preact-equivalent error). Save: screenshot of the blank state at `specs/belt-editor/repro/T410-pro-blank.png`; screenshot of the working SSG state (load with JS disabled) at `specs/belt-editor/repro/T410-pro-ssg.png`; full console error stack as `specs/belt-editor/repro/T410-console.txt`.
  - Done when: all three artifacts exist on disk; the bug is confirmed reproducible in a production build (not dev). If the bug does NOT reproduce, write `specs/belt-editor/BLOCKED.md` with the negative result and STOP.

- [ ] **T411** Diagnose the bug at the code level. Entry point: [site/src/components/editor/EditorIsland.tsx](../../site/src/components/editor/EditorIsland.tsx) — it dynamic-imports `BeltEditor` and hides the static panel once the import resolves. The error happens inside the dynamically-loaded `BeltEditor` or one of its children (`ModuleLibraryPanel`, `PlateEditor`, `AnglePrompt`, `GroupPrompt`, the inner SVG path in `BeltEditor`). Look for places where a component reference might resolve to an object instead of a function: `<X.Y>` where `X` is a namespace import that should be a component, `<modules.foo>` where `modules` is a dictionary, conditional component-as-data patterns, default-vs-named-export confusion. Verify `BeltEditor.tsx` actually has a default export that's a function (current code says yes — the bug may be one layer deeper). Write the diagnosis at `specs/belt-editor/repro/T411-diagnosis.md` with `file:line` references and the specific JSX element identified.
  - Done when: `T411-diagnosis.md` names the exact `file:line` where an object is being rendered as a component, and explains why the production build fails while dev mode may not.

- [ ] **T412** Fix the bug at the diagnosed location. Make the minimal change that makes the page render correctly after hydration. Do NOT refactor surrounding code. Do NOT introduce abstractions. The fix is small or you have not diagnosed the right thing. Re-run T410's repro after the fix.
  - Done when: re-running T410's repro shows the page renders and stays rendered; `specs/belt-editor/repro/T412-pro-hydrated.png` shows the interactive editor (not the static SSG fallback); the console contains zero errors.

- [x] **T413** Fix the latent defect in [EditorIsland.tsx](../../site/src/components/editor/EditorIsland.tsx). The current code calls `import('./BeltEditor')` inside the component body (not inside an effect), so the import fires on every render until the signal updates. Wrap it in a Preact `useEffect` (or equivalent) so the dynamic import fires exactly once. This is NOT the cause of the T410 bug, but is a separate code smell flagged in the original triage. While the file is open, fix it. **Sequential after T412** — same file.
  - Done when: the `import('./BeltEditor')` call lives inside an effect; the editor still hydrates on `/loadouts/pro/`; the page does not flash an extra time on re-renders; no console warnings introduced.

- [ ] **T414** [P] Parametrize `site/tests/e2e/user/w-user-1.spec.ts` (and other tests in `site/tests/e2e/user/` that hardcode `/loadouts/trainer/`) to run across all four preset routes: `walker`, `hiker`, `trainer`, `pro`. Use Playwright's `test.describe.serial` or a parameterized `for (const preset of PRESETS)` pattern. The hydration assertion (`.editor-island[data-editor-hydrated]`, `svg.belt-editor-svg`, no console errors) MUST run for every preset.
  - Done when: `find site/tests/e2e -name '*.spec.ts' | xargs grep -l 'loadouts/'` shows tests referencing all four preset slugs; `cd site && npm run test:e2e` runs more than 4× as many test cases as before T414.

- [ ] **T415** [P] Add a "stays visible after hydration" assertion to the parametrized W-USER-1 test. After `waitForHydration`, wait an additional 2000 ms and assert that `.editor-island[data-editor-hydrated]` is still visible AND that `document.querySelector('main')?.getBoundingClientRect().height` is greater than 100. This is the specific assertion that would have caught the May 22 bug.
  - Done when: the assertion is present in W-USER-1; the test passes on all four presets in a production build; running the test against the pre-T412 code (verify in git stash) makes it fail.

- [ ] **T416** [P] Add a Playwright visual-regression test with JavaScript ENABLED for all four preset routes. The existing `site/tests/e2e/vr-presets.spec.ts` uses `javaScriptEnabled: false` — it's fine to keep for the SSG path, but it cannot exercise hydration. Add a sibling `site/tests/e2e/vr-presets-hydrated.spec.ts` that loads each preset with JS enabled, waits for hydration, waits an extra 1500 ms for animations to settle, and takes a viewport screenshot for comparison. Use `maxDiffPixelRatio: 0.05`.
  - Done when: snapshot files exist for all four hydrated presets under `site/tests/e2e/__screenshots__/`; the test passes against the fixed code; running it against the pre-T412 code fails.

- [ ] **T417** Read [site/src/pages/loadouts/[slug].astro](../../site/src/pages/loadouts/[slug].astro) and confirm every preset slug from [loadouts.md](../../loadouts.md) (`walker`, `hiker`, `trainer`, `pro`) is exercised by at least one E2E test in the JS-enabled tier (T414 + T415) AND the hydrated VR tier (T416). Cross-check mechanically: parse the slug list from `loadouts.md`, grep the tests directory, fail if any preset is missing. Write the matrix to `specs/belt-editor/repro/T417-coverage-matrix.md`.
  - Done when: `T417-coverage-matrix.md` lists each preset slug with ≥ 2 test references (one workflow, one VR-hydrated); script that produced the matrix is checked in and re-runnable.

**Phase 14 checkpoint**: hydration bug fixed; all four preset routes covered in both workflow + VR-hydrated tiers; coverage matrix on disk.

---

## Phase 15: Re-validate the entire feature through the hardened gate

**Goal**: The whole belt-editor feature must pass through the new pre-PR gate from a clean state, with proof artifacts showing non-zero work and non-zero coverage on the routes that actually broke.

**Protocol notes**:
- T423 references `specs/belt-editor/validate/phase{13,14,15}/verification.json` — these are produced by the parallel runner's review agent (per `parallel_runner.py:build_review_prompt`). When working manually, emit the schema from `reference/proof-discipline.md § verification.json schema`: at least one entry per task, each entry having `commands_run`, `artifacts_inspected`, and `lie_check`.
- Prior agent claims (`specs/belt-editor/claims/completion-T*.json`) and validation records (`specs/belt-editor/validate/phase{1..12}/`) MUST be treated as advertising, not state. Re-derive from disk; trust the substrate.

- [ ] **T420** From a clean checkout state (no `site/dist/`, no `site/test-logs/`, no `site/node_modules/.vite`), run `cd site && npm run pre-pr`. Copy `test-logs/pre-pr/summary.json` and `test-logs/e2e/run-summary.json` into `specs/belt-editor/validate/phase15/proof-artifacts/`. Verify: `summary.json` shows `overall: "pass"`; every step is `status: "pass"`; every step with a `proof_path` has `proof_ok: true`; `run-summary.json` shows `executed >= expected_spec_count` and `status: "pass"`.
  - Done when: `proof-artifacts/summary.json` and `proof-artifacts/run-summary.json` exist on disk and meet the checks above.

- [ ] **T421** Run `cd site && node scripts/pre-pr-proof.mjs` and save its stdout to `specs/belt-editor/validate/phase15/pre-pr-proof.md`. This is the human-readable artifact that goes into the PR description.
  - Done when: `pre-pr-proof.md` exists; shows per-step pass/fail with counts; is non-empty.

- [ ] **T422** Verify the bug from T410 no longer reproduces. Run `cd site && npm run preview` (or rely on `playwright.config.ts`'s `webServer` block); in Playwright with full hydration enabled, open all four presets — `walker`, `hiker`, `trainer`, `pro` — and take screenshots. Save to `specs/belt-editor/validate/phase15/screenshots/T422-{slug}-hydrated.png`. Each MUST show the editor SVG visible and interactable, not the static SSG fallback, and not blank.
  - Done when: all four screenshots exist on disk; each clearly shows a hydrated editor (verify via opening + visual inspection or pixel-content height check ≥ 100 px).

- [ ] **T423** Verify the runner's review agent (or your manual equivalent) emits a `verification.json` per phase under `specs/belt-editor/validate/phase{13,14,15}/`. Each file MUST follow the schema in `agent-framework/.claude/skills/spec-kit/reference/proof-discipline.md § verification.json schema` — at least one entry per task in that phase, each entry having `commands_run`, `artifacts_inspected`, and `lie_check`. The runner refuses to mark a phase REVIEW-CLEAN unless this artifact exists and is non-vacuous.
  - Done when: all three `verification.json` files exist with the required schema; running `agent-framework/.claude/skills/spec-kit/parallel_runner.py` against this branch reports each phase as REVIEW-CLEAN, not vacuous-rejected.

- [ ] **T424** Diff the test set for `/loadouts/<preset>/` before vs after this remediation. Before: `grep -l 'loadouts/' site/tests/e2e/**/*.spec.ts | xargs grep -l 'trainer'` returns ~6 files; `walker`/`hiker`/`pro` references return 0–1 files. After: all four presets exercised in ≥ 2 tiers (workflow + VR-hydrated). Save the before/after grep output to `specs/belt-editor/validate/phase15/coverage-delta.md`.
  - Done when: `coverage-delta.md` shows a 4× increase in preset-coverage cells (4 presets × ≥ 2 tiers = 8 cells, vs 1 preset × 2 tiers = 2 cells before); grep commands embedded in the doc are re-runnable.

- [ ] **T425** Commit the remediation in a single commit titled `fix(T412): EditorIsland hydration bug + coverage gap closure (post-mortem of T367)`. Body includes: the proof summary from T421; the screenshot paths from T422; the coverage delta from T424; a one-paragraph note that this work was driven by the May 22 incident and uses the proof-discipline framework now in place. Do NOT amend any prior commit.
  - Done when: the commit exists on `HEAD`; `git show HEAD --stat` shows all of T410–T424's artifacts; the title matches exactly; the body includes all four required sections.

**Phase 15 checkpoint**: pre-PR gate passes from a clean state with proof artifacts; all four presets hydrate correctly in a real browser; verification.json files non-vacuous; single commit ready for PR.

---

## Dependency graph

```
Phase 1 (SCAD prereqs) ──┐
                         ├──> Phase 3 (data model) ──> Phase 4 (editor lib)
Phase 2 (test infra) ────┘                                  │
                                                            ├──> Phase 5 (palette/plate UI) ──┐
                                                            ├──> Phase 6 (belt UI) ───────────┤
                                                            └──> Phase 9 (collision) ─────────┤
                                                                                              ├──> Phase 7 (persistence/undo) ──> Phase 8 (import/export) ──┐
                                                                                              │                                                              │
                                                                                              └──> Phase 10 (a11y) ──────────────────────────────────────────┤
                                                                                                                                                             ├──> Phase 11 (E2E hardening) ──> Phase 12 (polish) ──> Phase 13 (proof retrofit) ──> Phase 14 (fix + coverage) ──> Phase 15 (re-validate)
```

Phases 5, 6, 9 can be done in parallel by separate agents after Phase 4 lands. Phase 10 also parallel after Phases 5+6.

Phases 13/14/15 are the **remediation phases** added after the May 22 incident (see [remediation-phases-prompt.md](remediation-phases-prompt.md)). They run strictly serially: Phase 13 lands the proof-artifact substrate, Phase 14 fixes the bug + closes the coverage gap on that substrate, Phase 15 re-validates the whole feature through the hardened gate. Within Phase 14, T414/T415/T416 are `[P]` (different test files); T412 and T413 are serial (same file).

## Parallelization summary

- T004 [P] with T001..T003 (different SCAD files).
- T006, T007 [P] with T005 (different config files).
- T014 [P] with T013 (separate registries).
- T016 [P] with T011 (test vs implementation can land same PR).
- T022 [P] with T021 (different files).
- T028 [P] (share encode/decode independent of store).
- T035 [P] (Astro routes independent of components).
- T049, T050 [P] (test files).
- T055 [P] (gallery "Validate now" is a small standalone feature).
- T060..T063, T081 [P] (each E2E task is a different test file).
- T089 [P] (loadouts.md doc update).
- T405, T406 [P] (different CLAUDE.md sections / files).
- T414, T415, T416 [P] (different test files; T412 + T413 serial — same `EditorIsland.tsx`).

## Traceability summary

- Every FR in spec.md is touched by ≥1 task above.
- Every SC in spec.md has its validating task tagged `[SC-xxx]`.
- Every workflow in workflows.md has its E2E task in Phase 11.
- Every IC in plan.md has `[produces/consumes]` tags on relevant tasks.
- Every PREREQ in spec.md is a Phase 1 task.

## Out of scope (Non-Goals reminder)

Tasks NOT to generate, per spec.md Non-Goals:
- No cloud-sync tasks (no backend, no auth, no Firestore/Supabase).
- No 3D-editor-view tasks (collision is in a worker, not a render).
- No checkout-integration tasks (BOM exists, ordering is a v2 feature).
- No auto-arrange / assistant tasks.
- No multi-user collaboration tasks.
- No server-stored share-link tasks.
