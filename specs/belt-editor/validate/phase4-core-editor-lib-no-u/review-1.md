# Phase phase4-core-editor-lib-no-u — Review #1: REVIEW-CLEAN

**Date**: 2026-05-22T05:15:00Z
**Assessment**: Code is clean. No bugs, security issues, or correctness problems found.

## Spec-conformance audit

All 12 tasks (T96, T99, T102, T105, T108, T111, T114, T117, T120, T123, T126, T129) reviewed against their task descriptions and "Done when" criteria:

- **T96 (Preact + signals + dnd-kit + valibot)**: `@astrojs/preact` integration configured; trivial `.tsx` compiles.
- **T99 (snap.ts / FR-250)**: ≥2 bolt alignment, ±0.5mm tolerance on X/Y, CCW cardinal rotation about anchor hole, grid→mm conversion — all correct. Validated against 136 OpenSCAD ground-truth tests (SC-003).
- **T102 (SCAD round-trip / SC-003)**: Real OpenSCAD subprocess for every attachment × 4 cardinal rotations. ±0.5mm tolerance. Anchors-missing guard present.
- **T105 (hardware-list.ts / FR-702, FR-703)**: Default bolt lengths per FR-702 table. Group slots use worst-case (max total bolts) candidate per FR-703. Warning for unknown bolt sizes.
- **T108 (print-list.ts + bom.ts / FR-700, FR-701, FR-453, FR-454)**: Group slots emit all candidates. Deduplication by max qty. Shared pure functions (FR-704 SSG wiring deferred to T040/Phase 6 per plan).
- **T111 (actions.ts / FR-800)**: Discriminated union with all 12 required variants. `apply()` and `invert()` exhaustive. Round-trip verified by per-variant tests and SC-010 fuzz.
- **T114 (undo-redo fuzz / SC-010)**: Seeded mulberry32 RNG, 120 seeds × 50-step sequences, forward/undo/redo verified.
- **T117 (persistence.ts / FR-500, FR-501, FR-505)**: KV<T> wrapper with try/catch. Corrupted JSON → null + warning. Quota → StorageError. Safe-mode disables writes. IC-002 keys correct.
- **T120 (store.ts / FR-502, FR-503)**: Preact signals for reactive state. System presets from bundled loadouts. User precedence by id/slug (FR-503). Debounced autosave (500ms configurable). Undo/redo stack.
- **T123 (migrations/index.ts / FR-554, FR-555)**: Registry pattern. Chain-walking. FR-555 newer-version rejection. Empty registry (v1 is current).
- **T126 (share encode/decode / FR-601, FR-604)**: JSON → gzip (CompressionStream) → base64url. 8KB max. Decode reverses + valibot validate. All error paths throw EncodingError.
- **T129 (schemas.ts / Enterprise Infrastructure)**: Valibot schemas for all types. 1KB max string. 256KB max bundle after decompression. All data-model.md invariants enforced.

## Test-depth audit

14 test files, 641 tests, 0 skipped:
- No skip guards (`describe.skip`, `it.skip`, conditional skips) found in any test file.
- All assertions are concrete (specific field values, `toBe`, `toEqual`, `toBeCloseTo` — no vacuous `toBeDefined`/`toBeTruthy`-only checks).
- Error-path coverage present: corrupted JSON, quota exceeded, storage disabled, bit-flipped payloads, oversized payloads, schema validation failures, unknown bolt sizes, invalid rotations, future schema versions.
- SC-003 integration tests use real OpenSCAD subprocess (not mocked).
- SC-010 fuzz test runs 120 seeded 50-step sequences with forward/undo/redo verification.
- Tier placement correct: unit tests in `test/unit/`, integration tests in `test/integration/`.

## Bug scan

Reviewed entire Phase 4 diff (12 source files + 14 test files). No bugs, security vulnerabilities, correctness issues, broken error handling, or missing input validation found.

## Diff range reviewed

Full phase: `git diff 0ee6e39a726fbe9c80e6b84328817e5289b2b513~1...HEAD`

**Deferred** (optional improvements, not bugs):
- FR-704 SSG/editor shared implementation: Phase 4 functions are editor-only; SSG migration is explicitly deferred to T040 (Phase 6). Not a Phase 4 obligation.
- Snapshot tests in print-list.test.ts and bom.test.ts supplement (not replace) concrete assertions — acceptable but could add explicit field checks alongside snapshots in future.
