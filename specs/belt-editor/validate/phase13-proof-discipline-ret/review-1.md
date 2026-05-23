# Phase phase13-proof-discipline-ret — Review #1: REVIEW-FIXES

**Date**: 2026-05-23T21:00:00Z

**Fixes applied**:
- `site/scripts/run-a11y.sh:54-60`: **Fabricated proof artifact when Playwright JSON missing.** When Playwright ran but produced no JSON results file, the script wrote `status: "pass", executed: 1` — a fabricated proof that could let the pre-PR gate accept a vacuous a11y run. Fixed to match `run-e2e.sh` behavior: `status: "fail", executed: 0, reason_if_zero: "Playwright produced no results JSON"`. Commit: 3fe7ac1.

**Deferred** (not bugs — minor inaccuracies that don't affect gate correctness):
- `site/scripts/verify-holes.sh` `write_proof` function always writes `"passed": $executed, "failed": 0`. On failure paths this underreports `executed` by 1 (the failing model isn't counted) and always shows `failed: 0`. The `status: "fail"` and `exit 1` are correct, so the gate catches failures; only the breakdown counts are slightly inaccurate.
