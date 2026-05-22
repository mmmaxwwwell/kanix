# Phase phase11-e2e-hardening-one-ta — Review #2: REVIEW-FIXES

**Date**: 2026-05-22T15:42:00Z
**Fixes applied**:

1. **`site/tests/e2e/user/w-user-3.spec.ts` — vacuous `toBeTruthy()` on aria-labels replaced with format assertion**
   - **What was wrong**: Lines 125 and 134 used `expect(firstLabel).toBeTruthy()` and `expect(secondLabel).toBeTruthy()` as the only assertions on those values. Per test-depth audit rule #3, `toBeTruthy()` as the sole assertion is banned — it passes when the code returns any non-empty string, even a malformed label.
   - **What changed**: Replaced both with `expect(label).toMatch(/at \d+°/)` which validates the FR-753 accessible name format (`"<Module name> at <angle>°"`).

2. **`site/tests/e2e/user/w-user-7.spec.ts` — vacuous `toBeTruthy()` on saved module replaced with field check**
   - **What was wrong**: Line 227 used `expect(foundMod).toBeTruthy()` as the only assertion on the found module — no field checks followed. The test verified the belt was saved correctly but only checked the module existed without validating any of its properties.
   - **What changed**: Replaced with `expect(foundMod).not.toBeNull()` plus `expect(foundMod.mount).toHaveProperty("kind")` to verify the module has a well-formed mount object.

**Deferred** (optional improvements, not bugs):
- The `shimIdleCallback` helper is duplicated across 4 test files (`w-dev-1`, `w-user-1`, `w-user-2`, `w-user-17`). Could be extracted to a shared test utility.
- Several `if (!x) continue` guards in `w-user-14.spec.ts` (lines 175, 180, 247, 251) silently skip loop iterations in `page.evaluate()` callbacks. These are inside browser-context evaluation (not test assertions) so they don't violate the skip-guard rule, but could mask data issues.
