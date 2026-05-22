# Phase phase2-test-infrastructure- — Review #1: REVIEW-CLEAN

**Date**: 2026-05-22T00:00:00Z
**Assessment**: Code is clean. No bugs, security issues, or correctness problems found.

## Spec-conformance check

All six tasks (T41, T44, T47, T50, T53, T56) conform to their task descriptions and "Done when" criteria:

- **T41 (Vitest setup)**: `vitest.config.ts` with jsdom env + `test/unit/**` and `test/integration/**` includes. `test:unit` script added with `--passWithNoTests`. All devDeps installed.
- **T44 (axe-core/playwright)**: `@axe-core/playwright` in devDeps. `test:a11y` script with `--grep @a11y` filter. Handles the no-tests case.
- **T47 (size-limit)**: `size-limit` + `@size-limit/preset-small-lib` in devDeps. `.size-limit.json` with two entries: core editor (80KB gzip) and collision lib (250KB gzip). `size-check` script added.
- **T50 (verify-holes.sh)**: Script iterates registries (`attachments.ts`, `plates.ts`, `belt-clips.ts`), checks `.holes.json` existence and non-empty `anchors[]`, exits non-zero on first failure.
- **T53 (SCAD hole extractor)**: `extract-holes.sh` + `parse-csg.mjs` extract BOSL2 anchors. Wired into `npm run render` via `render-stl.sh`. All `.holes.json` files match IC-001 schema (`model`, `anchors[]` with `name/x/y/z/normal/boltSize`).
- **T56 (.gitignore)**: `site/test-logs/` and `site/.size-snapshot.json` ignored. `.holes.json` files remain tracked (comment documents this).

## Test-depth audit

No test files in the diff. This phase creates test infrastructure (Vitest config, axe-core, size-limit) — actual tests land in Phase 3+.

## Bug scan

Reviewed all 37 changed files. No bugs, security issues, or correctness problems that would cause runtime failures or data loss. Noted observations (not bugs):

- `test:a11y` script uses `|| [ $? -eq 1 ]` to handle Playwright's "no tests" exit code. This is correct for the current state (zero @a11y tests). Phase 10 (T59) will rewrite this when actual tests exist.
- `extract-holes.sh` places temp wrapper files in the source directory and cleans them per-iteration. If interrupted mid-file, a stale dotfile remains — harmless.
- `extract-holes.sh` defaults to 3×3 grid for unrecognized models. All registered models currently match known patterns, so the fallback is not exercised.

**Deferred** (optional improvements, not bugs):
- Consider using `--exit-on-no-tests` flag when Playwright adds it, rather than the exit-code check in `test:a11y`.
- The `extract-holes.sh` trap could also clean stale `.extract-holes-tmp-*` files from `scad/` and `scad/plates/`.
