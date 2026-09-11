# Silent-failure audit — 2026-05-22

One-time audit of every `exit 0`, `|| true`, `2>/dev/null`, and continue-on-error in shell scripts and CI configs. Each is classified: **REMOVED** (was a real silent skip), **JUSTIFIED** (legitimate use), or **HARDENED** (kept but no longer a gate-level failure mode).

## Removed silent skips

### `site/scripts/run-e2e.sh`
- **Before**: `exit 0` when Astro/API unreachable. The pre-PR gate inherited the 0 and reported "E2E passed" while running zero tests. **This is the bug that motivated this entire remediation work.**
- **After**: fails loud by default. `--allow-skip` flag (forbidden in CI) preserves the old behavior for interactive dev. Self-starts `astro preview` against `dist/` when missing. Always emits `test-logs/e2e/run-summary.json` with `executed`/`passed`/`failed` counts and a `reason_if_zero` field.

### `site/scripts/run-a11y.sh`
- **Before**: identical pattern to `run-e2e.sh` — silent exit 0 when Astro unreachable.
- **After**: same fail-loud-by-default treatment. Emits `test-logs/a11y/run-summary.json`.

### `site/package.json` pre-pr chain
- **Before**: `npm run typecheck && npm run lint && ... && npm run test:e2e && ...` — each step's exit code became the gate. A step exiting 0 with no work done passed silently.
- **After**: `node scripts/pre-pr.mjs` wraps every step and requires a proof artifact for each gated step. A step that exits 0 with no proof artifact (or with `executed: 0`) fails the gate. Legacy chain preserved as `pre-pr:legacy` for emergency comparison.

## Justified silent failures

These were inspected and kept because they're not gate-level failures.

### `scripts/stripe-listen-{start,stop}.sh` — `2>/dev/null || true` patterns
- These guard idempotent operations: `kill -0 "$pid" 2>/dev/null` checks whether a process exists without throwing, `cat $PID_FILE 2>/dev/null || true` tolerates a missing pid file on first run. They are not in any gate chain.

### `scripts/sync-env.sh` — `exit 0` when `.env` not present
- Intentional: the dev-shell auto-runs sync-env on entry, and on a fresh checkout there is no `.env` yet to sync. Failing here would block every fresh `nix develop`. The script is not a gate.

### `scripts/mcp-diagnose.sh` — `exit 0` on positive diagnoses
- This script is the diagnostic protocol described in `phases/implement.md` § "Auto-Unblocking step 2." `exit 0` means "the dep IS working" and is the correct success signal.

### `site/scripts/verify-holes.sh:29` — `|| true` on a `grep` extract
- The grep extracts a list of scad files. `|| true` keeps the pipeline moving when zero results match (which is a coverage gap, but it's signaled later by the empty list, not by a `grep` exit-1).

### `.github/workflows/api-ci.yml:86,101,112` — security scanners + `|| true`
- These are configured non-gating per upstream policy: semgrep / gitleaks / npm-audit produce reports uploaded to GitHub Security; their findings don't block merge. The local `scripts/security-scan.sh` has `SECURITY_SCAN_STRICT=1` for a stricter local gate. This is documented in [CLAUDE.md](CLAUDE.md) § "scripts/ci-local.sh".

### `.github/workflows/e2e.yml:87` — patrol Flutter tests `|| true`
- Patrol tests are flaky in CI emulators; the workflow uploads `patrol-*-results.json` as an artifact rather than gating on the exit code. This is a known weak spot; replacing it would require investing in emulator reliability work that's out of scope here.

### `.github/workflows/test.yml:76` — `exit 0` inside wait-for-server loop
- Inside a 30-second polling loop. `exit 0` is the success exit when the preview becomes reachable; the loop's failure path is `exit 1` on line 81. Correct.

## Hardened patterns (now produce proof artifacts)

### `site/playwright.config.ts`
- New `testMatch: "**/*.spec.ts"` + `testIgnore: []` — no silent test filtering.
- New `expected-spec-count.txt` emitted at config-load time; pre-pr cross-checks executed count against it. Catches "we ran fewer tests than we have spec files" — the failure mode where 25/29 specs quietly stopped running.
- New `webServer` block auto-starts `astro preview` against the prod build. Replaces the silent-skip-on-no-server failure mode.
- New `lintVacuousSpecs()` rejects spec files containing zero `expect(` calls. CI throws; local dev warns.

## What was NOT audited

- **`scripts/security-scan.sh`** — non-gating by design (see CLAUDE.md). Hardening it is a separate decision.
- **`process-compose.yml`** — service orchestration, not a gate.
- **`.specify/` scripts** — vendored from `specify` CLI, not in our edit surface.
- **Flutter analyzer / Dart-level scripts** — separate language ecosystem, separate audit.

## Verification

To re-audit:

```bash
grep -nE "exit 0|\\|\\| true|2>/dev/null" --include="*.sh" -r scripts site/scripts api/scripts test
grep -nE "continue-on-error|\\|\\| true" .github/workflows/*.yml
```

Any new hit on a gate-adjacent script (anything called from `pre-pr`, `ci-local.sh`, or CI workflow `run:` steps that decide pass/fail) MUST justify itself in this file or be removed.
