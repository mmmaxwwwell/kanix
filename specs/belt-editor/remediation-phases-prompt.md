# Belt-editor remediation — add Phases 13, 14, 15

You are extending the belt-editor feature in this repository (`specs/belt-editor/`) with three new phases that fix a class of bugs the original spec-kit run shipped, and re-validate the result against a hardened gate. The original run completed 12 phases with every agent reporting success, and shipped a hydration bug that made `/loadouts/pro/` go blank one second after load. The post-mortem traced the bug to:

1. The `/loadouts/<slug>/` page renders a static `BeltLayoutPanel` (SSG) and then hydrates `EditorIsland` over it. `EditorIsland` calls `import('./BeltEditor')` inside its render function on every render, sets `display: none` on the static panel once the component loads, and renders the dynamically-imported component. In production builds an SVG-rendering codepath inside `BeltEditor` (or one of its children) throws `Invalid type passed to createElement(): [object Object]` — i.e. something is being passed an object where a component is expected. The static panel is hidden and the editor never renders, so the page goes blank.
2. The pre-PR gate reported "all gates pass" while running zero E2E tests. The wrapper script `site/scripts/run-e2e.sh` had been coded to `exit 0` when required services weren't reachable. Other agents anchored on that green claim and the verifier accepted it without re-deriving.
3. The four spec files that did run were the visual-regression tests, which used `javaScriptEnabled: false` and therefore could not exercise hydration.
4. All other E2E specs were hardcoded to `/loadouts/trainer/`. The bug surfaced on `/loadouts/pro/`, `/loadouts/walker/`, and `/loadouts/hiker/` because nothing tested them with hydration.

The framework-level infrastructure to prevent this class of failure has already been put in place. You inherit:

- `site/scripts/run-e2e.sh` — fails loud by default, self-starts `astro preview` when missing, emits `test-logs/e2e/run-summary.json` with `executed`/`passed`/`failed` and `reason_if_zero`. The `--allow-skip` flag (forbidden in CI) preserves the old behavior for interactive dev.
- `site/scripts/run-a11y.sh` — same treatment.
- `site/playwright.config.ts` — `testMatch: "**/*.spec.ts"` with no silent filtering, a `webServer` block that builds + previews automatically, a vacuous-spec lint that rejects spec files with zero `expect(` calls, and `expected-spec-count.txt` for cross-checking.
- `site/scripts/pre-pr.mjs` — gate wrapper that requires every step to produce a proof artifact whose schema shows non-zero work. A step that exits 0 but produced no valid proof fails the gate. `npm run pre-pr` now invokes this; `npm run pre-pr:proof` prints the human-readable summary.
- `site/package.json` — `pre-pr` rewired to the new wrapper; `pre-pr:legacy` kept as a comparison path.
- `agent-framework/.claude/skills/spec-kit/reference/proof-discipline.md` — new canonical reference describing the artifacts-vs-claims discipline and the May 22 incident as a worked example.
- `agent-framework/.claude/skills/spec-kit/reference/validate-review.md` — extended with proof-artifact checks, silent-skip-as-FAIL rule, coverage-matrix-gap-as-FAIL rule, and real-runtime-verification requirement for UI phases.
- `agent-framework/.claude/skills/spec-kit/reference/verification.md` — extended with adversarial-stance rules, prior-claim-stripping requirement, `verification.json` schema, and a list of failure patterns derived from this incident.
- `agent-framework/.claude/skills/spec-kit/parallel_runner.py` — validate and review prompts now open with an adversarial stance and require reading `proof-discipline.md`; the review prompt requires emitting `verification.json` with `commands_run`, `artifacts_inspected`, and `lie_check` per task; the runner refuses to mark a phase REVIEW-CLEAN unless that verification.json exists and is non-vacuous; the runner-verify step now scans `test-logs/` for proof artifacts with `status != pass` or `executed == 0` and fails the phase on either; a coverage-matrix scanner detects production routes not exercised by any test and fails the phase.
- `kanix/specs/belt-editor/silent-failure-audit.md` — one-time audit of every `exit 0` / `|| true` / `2>/dev/null` in gate-adjacent scripts. Each is classified as REMOVED, JUSTIFIED, or HARDENED.

Your job is to use that hardened infrastructure to (a) fix the hydration bug, (b) close the coverage gaps the original run shipped with, (c) prove the fix works against all four preset routes, and (d) ship the result through the new gate so the failure mode cannot recur on this codebase.

## Phase 13 — Proof discipline retrofit (substrate hardening for this project)

**Goal**: Make every gate in this repository emit and consume proof artifacts that conform to `reference/proof-discipline.md`. Where the framework provided a wrapper, wire this project to it. Where the project has gate steps without proof artifacts, add the artifact emission. The end state is: every gated step on this repo can be re-derived from disk.

T401 — Wire `site/scripts/run-e2e.sh` and `site/scripts/run-a11y.sh` into the pre-PR gate via `npm run pre-pr` (already done at the script level; verify by running `npm run pre-pr` and confirming `test-logs/pre-pr/summary.json` is emitted with one entry per step and `overall: "pass"` or `overall: "fail"`). Done when: `node scripts/pre-pr-proof.mjs` prints a non-empty table after a clean run.

T402 — Audit every shell wrapper in `site/scripts/` and `scripts/` that's invoked from a gated context (anything called by `pre-pr`, `ci-local.sh`, or a CI workflow's `run:` step that decides pass/fail). For each, confirm the script emits a proof artifact at a predictable path with `status` + `executed` + `reason_if_zero` fields. Where missing, add it. Done when: `bash scripts/ci-local.sh --json` outputs a summary listing every job with its proof artifact path.

T403 — Add a `test-logs/.gitignore` if not already present that ignores generated artifacts but keeps the directory committed (`!.gitkeep`). Done when: `git status` after `npm run pre-pr` shows no untracked test-log files.

T404 — Add a CI workflow step (in `.github/workflows/e2e.yml` and any other workflow that runs gates) that, after the test step, fails the job if `test-logs/e2e/run-summary.json` shows `executed: 0` or `status != "pass"`. Done when: a deliberately-broken local run (delete `dist/`, run e2e) fails the workflow's verify step with a clear "executed: 0" message — verify locally by simulating the CI shell.

T405 [P] — Update `kanix/CLAUDE.md` § "Run scripts/ci-local.sh before pushing" with one paragraph naming the proof-artifact rule, pointing at `specs/belt-editor/silent-failure-audit.md`, and stating that any new wrapper in this repo MUST emit a proof artifact. Keep it short — the rule needs to fit in cache and be linkable, not be a tutorial.

T406 [P] — Update the top-level `kanix/CLAUDE.md` to add a section after the loadouts section: "## No silent skips. Ever." with the rule: a gate that returns 0 with `executed: 0` is a failure that MUST be treated as a bug, not a feature. Reference `proof-discipline.md` and the audit doc.

## Phase 14 — Fix the hydration bug and close the coverage gap

**Goal**: The actual user-visible defect on `/loadouts/pro/` (and any other preset route exhibiting the same blanking behavior). Coverage gaps that allowed this defect to ship are closed by code, not by promises.

T410 — Reproduce the bug. Run `cd site && npm run build && npm run preview`, open `http://localhost:4321/kanix/loadouts/pro/` in Chromium with devtools open, confirm the page renders for ~1 second then goes blank and confirm the console contains `Invalid type passed to createElement(): [object Object]` (or a Preact-equivalent error). Save a screenshot of the blank state at `specs/belt-editor/repro/T410-pro-blank.png` and a screenshot of the working SSG state (load with JS disabled) at `specs/belt-editor/repro/T410-pro-ssg.png`. Save the console error full stack as `specs/belt-editor/repro/T410-console.txt`. Done when: both screenshots and the console log exist on disk and the bug is confirmed reproducible. **If the bug does not reproduce after the build, do not proceed — write `BLOCKED.md` with the negative result and stop. Do not invent a fix for a bug you cannot reproduce.**

T411 — Diagnose the bug at the code level. `site/src/components/editor/EditorIsland.tsx` is the entry point — it kicks off a dynamic import inside the render function and hides the static panel once the import resolves. The error happens inside the dynamically-loaded `BeltEditor` (or one of its children: `ModuleLibraryPanel`, `PlateEditor`, `AnglePrompt`, `GroupPrompt`, the inner SVG rendering path in `BeltEditor` itself). Walk the rendered JSX in `BeltEditor.tsx` looking for places where a component reference might resolve to an object instead of a function — common shapes: `<X.Y>` where `X` is a namespace import that should be a component, `<modules.foo>` where `modules` is a dictionary, conditional component-as-data patterns, default-export-vs-named-export confusion in `import('./BeltEditor')`. The dynamic import in `EditorIsland` does `BeltEditor.value = mod.default;` — verify `BeltEditor.tsx` actually has a `default` export and that the default is a function (it is, per current code, but the bug may be one layer deeper). Write the diagnosis at `specs/belt-editor/repro/T411-diagnosis.md` with file:line references and the specific JSX element identified. Done when: that file names the exact line where an object is being rendered as a component, and explains why.

T412 — Fix the bug at the diagnosed location. Make the minimal change that makes the page render correctly after hydration. Do NOT refactor surrounding code. Do NOT introduce abstractions. The fix is small or you have not diagnosed the right thing. Done when: re-running T410's repro shows the page renders and stays rendered, the screenshot at `specs/belt-editor/repro/T412-pro-hydrated.png` shows the interactive editor (not the static SSG fallback), and the console contains zero errors.

T413 — Fix the latent defect in `EditorIsland.tsx`. The current code calls `import('./BeltEditor')` inside the component body (not inside an effect), so the import is kicked off on every render until the signal updates. Wrap it in a Preact `useEffect` (or equivalent) so the dynamic import fires exactly once. This is not the cause of the T410 bug but is a separate code smell flagged in the original triage; while you have the file open, fix it. Done when: the `import('./BeltEditor')` call is inside an effect, the editor still hydrates on `/loadouts/pro/`, and the page does not flash an extra time on re-renders.

T414 [P] — Parametrize `tests/e2e/user/w-user-1.spec.ts` (and the other tests in `tests/e2e/user/` that hardcode `/loadouts/trainer/`) to run across all four preset routes: `walker`, `hiker`, `trainer`, `pro`. Use Playwright's `test.describe.serial` or a parameterized `for (const preset of PRESETS)` pattern. The hydration assertion (`.editor-island[data-editor-hydrated]`, `svg.belt-editor-svg`, no console errors) MUST run for every preset. Done when: `find tests/e2e -name '*.spec.ts' | xargs grep -l 'loadouts/'` shows tests referencing all four preset slugs, and `npm run test:e2e` runs > 4× as many test cases as before T414.

T415 [P] — Add a "stays visible after hydration" assertion to the parametrized W-USER-1 test. After `waitForHydration`, wait an additional 2 seconds and assert that `.editor-island[data-editor-hydrated]` is still visible AND the parent main element contains > 100 pixels of rendered content (use `page.evaluate(() => document.querySelector('main')?.getBoundingClientRect().height)`). This is the specific assertion that would have caught the May 22 bug. Done when: the assertion is present and the test passes on all four presets in a production build.

T416 [P] — Add a Playwright visual-regression test with JavaScript ENABLED for all four preset routes. The existing `tests/e2e/vr-presets.spec.ts` uses `javaScriptEnabled: false` to "stabilize" snapshots — that test is fine to keep for the SSG path, but it cannot exercise hydration. Add a sibling `tests/e2e/vr-presets-hydrated.spec.ts` that loads each preset with JS enabled, waits for hydration, waits an extra 1.5 seconds (for any post-hydration animations to settle), and takes a viewport screenshot for comparison. `maxDiffPixelRatio: 0.05` like the existing test. Done when: snapshot files exist for all four hydrated presets and the test passes against the fixed code.

T417 — Read `site/src/pages/loadouts/[slug].astro` and confirm every preset slug from `loadouts.md` (`walker`, `hiker`, `trainer`, `pro`) is exercised by at least one E2E test in the JS-enabled tier (T414 + T415) AND the hydrated VR tier (T416). Cross-check this mechanically: parse the slug list from `loadouts.md`, grep the tests directory, fail if any preset is missing. Write the matrix to `specs/belt-editor/repro/T417-coverage-matrix.md`. Done when: that file lists each preset slug with at least two test references (one workflow, one VR) per slug.

## Phase 15 — Re-validate the entire feature through the hardened gate

**Goal**: The whole belt-editor feature must pass through the new pre-PR gate from a clean state, with proof artifacts that show non-zero work and non-zero coverage on the routes that actually broke.

T420 — From a clean checkout state (no `dist/`, no `test-logs/`, no `node_modules/.vite`), run `cd site && npm run pre-pr`. Capture `test-logs/pre-pr/summary.json` and `test-logs/e2e/run-summary.json` to `specs/belt-editor/validate/phase15/proof-artifacts/`. Done when: `summary.json` shows `overall: "pass"`, every step is `status: "pass"`, every step that has a `proof_path` has `proof_ok: true`, and the E2E run-summary shows `executed >= expected_spec_count` and `status: "pass"`.

T421 — Run `node scripts/pre-pr-proof.mjs` and save its output to `specs/belt-editor/validate/phase15/pre-pr-proof.md`. This is the human-readable artifact that goes into the PR description. Done when: that file exists and shows per-step pass/fail with counts.

T422 — Verify the bug from T410 no longer reproduces. Run `cd site && npm run preview` (or rely on the webServer block in playwright.config), open all four presets in sequence — walker, hiker, trainer, pro — in Playwright with full hydration enabled, and take screenshots. Save to `specs/belt-editor/validate/phase15/screenshots/` as `T422-{slug}-hydrated.png`. Each MUST show the editor SVG visible and interactable, not the static SSG fallback and not a blank page. Done when: all four screenshots exist on disk and each clearly shows a hydrated editor.

T423 — Run the spec-kit's review agent in adversarial mode against this remediation work. The runner spawns it automatically at phase boundary, but if running manually, the prompt at `parallel_runner.py:build_review_prompt` now requires a `verification.json` with `commands_run`, `artifacts_inspected`, and `lie_check` per task. Verify the runner refuses to mark this phase REVIEW-CLEAN unless that artifact is present and non-vacuous. Done when: `specs/belt-editor/validate/phase13/verification.json`, `specs/belt-editor/validate/phase14/verification.json`, and `specs/belt-editor/validate/phase15/verification.json` exist with the schema described in `reference/proof-discipline.md` § "verification.json schema" — at least one entry per task in each phase, each entry having all three required fields.

T424 — Diff the test set for `/loadouts/<preset>/` before and after this remediation. Before: `grep -l 'loadouts/' tests/e2e | xargs grep -l 'trainer'` returns ~6 files; `walker`/`hiker`/`pro` references return 0–1 files. After: all four presets should be exercised in 2+ tiers (workflow + VR-hydrated). Save the before/after grep output to `specs/belt-editor/validate/phase15/coverage-delta.md`. Done when: that file shows a 4× increase in preset coverage cells (4 presets × ≥2 tiers = 8 cells, vs. 1 preset × 2 tiers = 2 cells before).

T425 — Commit the remediation. Title the commit `fix(T412): EditorIsland hydration bug + coverage gap closure (post-mortem of T367)`. Body includes the proof summary from T421, the screenshots referenced from T422, the coverage delta from T424, and a one-paragraph note that this work was driven by the May 22 incident and uses the proof-discipline framework now in place. Do NOT amend any prior commit. Done when: the commit is on disk and `git show HEAD --stat` shows all of T410–T424's artifacts.

## Phase dependencies

```
Phase 13 (substrate retrofit) ──> Phase 14 (bug fix + coverage) ──> Phase 15 (re-validate)
```

Phase 13 lands first because Phase 14's E2E tests must have somewhere to write proof artifacts and Phase 15 must have a hardened gate to pass through. Phase 14's parallelizable tasks (T414, T415, T416 marked `[P]`) can run in parallel by separate agents — they touch different test files. T412 (the actual fix) is sequential because T413 modifies the same file.

## Mandatory protocol notes for the runner and agents

**On reading prior agent claims.** The prior twelve phases' completion claims (`specs/belt-editor/claims/completion-T*.json`) and validation records (`specs/belt-editor/validate/phase*/`) contain assertions that turned out to be false. Any agent working on Phase 13–15 MUST treat those files as advertising, not state. Read them only to know what claims need falsifying. When the substrate (artifacts on disk, output of re-run commands, behavior in a real browser) disagrees with a claim, the substrate wins. See `reference/proof-discipline.md` rule #6 and `parallel_runner.py:build_validate_prompt`'s adversarial stance.

**On bug reproducibility.** T410 requires reproducing the bug before fixing it. If the bug does not reproduce locally after a clean production build (it might not — the dev-server-only Vite optimize-deps race was a separate confounding issue), write `BLOCKED.md` with the negative result and STOP. Do NOT invent a hypothetical fix. The user reported the bug against `npm run preview` (production build), and you must reproduce it in that exact environment to know what you are fixing.

**On not regressing the loadouts data model.** The `Loadout` and `Belt`+`Module` data shapes in `site/src/data/loadouts.ts` were the subject of the original Phase 3 migration. Do not touch them. The fix is in the editor component layer, not the data layer.

**On test quality.** The new tests added in T414/T415/T416 MUST assert observable behavior (DOM state, screenshot pixel content), NOT internal implementation details. Specifically: do NOT assert that any specific React/Preact internal property is set, do NOT assert on signal values, do NOT assert that any particular module was imported. Assert what a user sees: editor visible, content > 100px tall, console error-free. The May 22 bug shipped specifically because tests asserted on the `[data-editor-hydrated]` attribute (an implementation detail) instead of "the page is still visible 2 seconds later" (a user observation).

**On the verifier agent's input.** When the runner spawns the validate or review agent at the boundary of Phase 13, 14, or 15, the agent MUST NOT read prior completion claims as load-bearing input. The runner now strips them from the prompt (per `reference/verification.md`). If you find yourself reaching for `claims/completion-T367.json` to "see what was done," stop — re-derive from the diff and the artifacts.

## Outputs the runner expects after this work

- `specs/belt-editor/repro/T410-pro-blank.png`, `T410-pro-ssg.png`, `T410-console.txt`
- `specs/belt-editor/repro/T411-diagnosis.md`
- `specs/belt-editor/repro/T412-pro-hydrated.png`
- `specs/belt-editor/repro/T417-coverage-matrix.md`
- `specs/belt-editor/validate/phase13/verification.json`
- `specs/belt-editor/validate/phase14/verification.json`
- `specs/belt-editor/validate/phase15/verification.json`
- `specs/belt-editor/validate/phase15/proof-artifacts/run-summary.json` (and the rest)
- `specs/belt-editor/validate/phase15/pre-pr-proof.md`
- `specs/belt-editor/validate/phase15/screenshots/T422-{walker,hiker,trainer,pro}-hydrated.png`
- `specs/belt-editor/validate/phase15/coverage-delta.md`
- A single commit titled `fix(T412): EditorIsland hydration bug + coverage gap closure (post-mortem of T367)` containing all the above

## What a successful completion looks like

1. `npm run pre-pr` exits 0 with `test-logs/pre-pr/summary.json: {overall: "pass"}` AND `test-logs/e2e/run-summary.json: {status: "pass", executed: > expected_spec_count of pre-remediation}`.
2. `http://localhost:4321/kanix/loadouts/pro/` in a real browser shows the interactive editor that stays visible after hydration.
3. Same for walker, hiker, trainer.
4. The verification.json files for all three phases pass the runner's vacuous-record rejection check.
5. No prior agent's claim was relied on; every claim in the new work is backed by an artifact on disk that the runner can re-read.
