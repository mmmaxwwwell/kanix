# Phase phase10-a11y-polish-fr-750-s — Review #1: REVIEW-FIXES

**Date**: 2026-05-22T10:00:00Z
**Fixes applied**:
- `site/test/integration/plate-editor.test.tsx`: FR-755 shape+color distinction tests had conditional guards (`if (alignedDots.length > 0)`) that made assertions vacuous — the unaligned test always passed without checking anything because the test fixture's 2-hole attachment aligned perfectly with the mount grid. Replaced with a misaligned 2-hole fixture (second hole at x=15mm, between mount holes at 10mm and 20mm) that reliably produces unaligned preview dots. Removed conditional guards from both aligned and unaligned tests and asserted dot counts directly. Commit: dcd47c8.

**Deferred** (optional improvements, not bugs):
- `site/scripts/run-a11y.sh` silently exits 0 when Astro is not running (same pattern as pre-existing `run-e2e.sh`). In CI the server is started first so this doesn't trigger, but locally `npm run test:a11y` without a server produces a false green. This is a pre-existing project convention for E2E-style tests, not a phase 10 regression.
