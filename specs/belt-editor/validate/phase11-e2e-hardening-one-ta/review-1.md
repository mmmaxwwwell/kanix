# Phase phase11-e2e-hardening-one-ta — Review #1: REVIEW-FIXES

**Date**: 2026-05-22T15:35:00Z
**Fixes applied**:

1. **`site/tests/e2e/dev/dev-workflows.spec.ts` — W-DEV-4 skip guard removed + vacuous assertion fixed**
   - **What was wrong**: `test.skip(!fs.existsSync(distDir), ...)` is a banned skip guard per testing.md § Zero-skips rule. Additionally, `expect(result).toBeDefined()` was the only assertion — vacuous since `execSync` always returns a string or throws.
   - **What changed**: Replaced skip guard with `expect(fs.existsSync(distDir)).toBe(true)` (fails instead of skipping). Replaced vacuous assertion with `expect(result.length).toBeGreaterThan(0)`.

2. **`site/tests/e2e/dev/dev-workflows.spec.ts` — W-DEV-8 skip guard removed**
   - **What was wrong**: `test.skip(true, "npm run pre-pr not yet defined (T086)")` is a banned skip guard. Since T086 is complete, the condition `!pkgJson.scripts?.["pre-pr"]` would be false, but the guard pattern itself violates the zero-skips rule.
   - **What changed**: Replaced with `expect(pkgJson.scripts?.["pre-pr"]).toBeTruthy()` — fails with a clear message if the script is missing, never skips.

3. **`site/tests/e2e/dev/w-dev-1.spec.ts` — HMR test removed from E2E suite**
   - **What was wrong**: `test.skip(true, "HMR test requires Vite dev server")` always skips in CI (E2E runs against the preview server, not `npm run dev`). Per testing.md: "If a test physically cannot run in the target environment, exclude it from the test list at list-building time — it must be absent, not skipped."
   - **What changed**: Removed the HMR test case entirely. The W-DEV-1 workflow spec says "manual + smoke via Playwright" — the remaining tests (DOM structure, hydration, perf budget) cover the Playwright smoke portion. HMR is manual-only. Cleaned up unused `fs`, `path`, `fileURLToPath`, `SITE_ROOT` imports.

**Deferred** (optional improvements, not bugs):
- Several E2E tests use `toBeTruthy()` as null guards before accessing properties (e.g., `w-user-5.spec.ts:402,407`, `w-user-7.spec.ts:218,227`). These are followed by concrete field assertions so they serve a purpose, but could be replaced with more descriptive assertions like `expect(found).not.toBeNull()`.
- The `shimIdleCallback` helper is duplicated across 4 test files (`w-dev-1`, `w-user-1`, `w-user-2`, `w-user-17`). Could be extracted to a shared test utility.
