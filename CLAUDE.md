# Kanix - Claude Code Instructions

## Agent policy: no auto-memory in this repo

Do **not** write to the auto-memory system (`~/.claude/projects/-home-max-git-kanix/memory/`) while working in this repo. Project knowledge belongs in version-controlled docs, not in per-machine memory files that other contributors can't see.

If a gotcha or convention seems worth remembering, put it in a `CLAUDE.md`:

- **Repo-wide** instructions → this file ([CLAUDE.md](CLAUDE.md)).
- **Subsystem-specific** instructions → a `CLAUDE.md` at the subsystem root (e.g. [stl-pipeline/CLAUDE.md](stl-pipeline/CLAUDE.md), [api/CLAUDE.md](api/CLAUDE.md) when one exists).

Do not read from auto-memory either — treat the kanix memory directory as empty.

## Loadouts and the Belt Editor

### Data model overview

The site has two parallel data shapes in
[site/src/data/loadouts.ts](site/src/data/loadouts.ts):

| Shape | Purpose | Types |
|-------|---------|-------|
| **Legacy `Loadout[]`** | Powers `/loadouts/<slug>/` detail pages, print lists, product sections, and kit pricing | `Loadout`, `LoadoutModule`, `resolveLoadout()`, `summarizeLoadoutPrintList()`, etc. |
| **Editor `Belt[]` + `Module[]`** | Powers the interactive belt editor at `/belt-editor/` — top-down belt visualization, snap math, collision detection | `Belt`, `Module` (from `site/src/lib/editor/types.ts`), exported as `belts` and `beltModules` |

Both shapes are **generated from [loadouts.md](loadouts.md)** at the repo
root. The markdown is the single authoring source; `loadouts.ts` is a
build artifact that agents regenerate on demand.

### Authoring source: loadouts.md

When the user asks to add, edit, or reorder a loadout:

1. Edit `loadouts.md` (the human-readable source).
2. Regenerate `site/src/data/loadouts.ts` by translating the markdown
   sections into both `Loadout` objects **and** `Belt` + `Module` records
   per the protocol in `loadouts.md`'s "Instructions for Claude" section.
3. Validate every attachment slug exists in
   [site/src/data/attachments.ts](site/src/data/attachments.ts) before
   writing.
4. Run `cd site && npm run build` (inside `nix develop`) to confirm.

Do not edit `loadouts.ts` directly without also updating `loadouts.md` —
the next regeneration will silently undo the change.

## Product lines (the site's organizing spine)

The site is organized around **three top-level product lines**. Lines are
the *primary* IA — the homepage leads with them, nav points to them, and
every product belongs to exactly one line. "Bespoke" is an *attribute* of
a product, not a line of its own.

| # | Line | Slug | Kind | Members |
|---|------|------|------|---------|
| 1 | **Belt System** | `belt-system` | Printed / open-source | The 3D-printed plates, modules ([attachments.ts](site/src/data/attachments.ts)), loadouts ([loadouts.md](loadouts.md)), and the belt editor |
| 2 | **Leashes** | `leashes` | BioThane | Traffic Handle (~1 ft), 2/4/6 ft leashes, and the quick-detach hands-free heel lead (also surfaced as a belt module) |
| 3 | **Collars** | `collars` | BioThane (made to measure) | Made-to-measure flat collar, martingale collar, and e-collar receiver strap |

There is **no `family` or classification field** on a line — each line just
carries the qualities it has. The two broad groupings, for description only:

- **Printed / open-source** (Belt System only) — downloadable STLs under
  CC-BY-NC-ND, "print it yourself." All existing module/loadout/editor
  framing stays exactly as-is.
- **BioThane** (Leashes and Collars) — physical goods Kanix makes and sells,
  **no open-source framing**. Among these, *bespoke* (made to measure) is an
  attribute of the Collars line's products only; the Leashes line's products
  ship at stock sizes. Keep the BioThane lines visually and structurally
  distinct from the printed Belt System so the two don't blur together.

### Data model

- **Spine — authoring source:** [lines.md](lines.md) at the repo root
  defines the six lines and what belongs to each.
- **Spine — site data:** [site/src/data/lines.ts](site/src/data/lines.ts)
  is the typed single source of truth for the lines; everything references
  it.
- **Bespoke product detail — authoring source:**
  [collars-leashes.md](collars-leashes.md) at the repo root.
- **Bespoke product detail — site data:**
  [site/src/data/bespoke.ts](site/src/data/bespoke.ts).
- **Pages:** `/lines/` overview, `/lines/<slug>/` per line, and bespoke
  product pages under `/gear/<slug>/`. The Belt System line's overview
  links to the existing modules / loadouts / belt-editor surfaces.

When editing the taxonomy: update `lines.md` → `lines.ts`. When editing a
bespoke product: update `collars-leashes.md` → `bespoke.ts`. Then run
`cd site && npm run build`.

### Bespoke shared spec (lines 2–6)

- **Material:** BioThane, sourced from **buckleguy.com**.
- **Collars & straps** ship with a **quick-release buckle** and are
  **adjustable a couple inches tighter** than nominal neck size.
- **Leashes & heel leads** terminate in a **swivel carabiner**
  ([1305TN-D, black](https://www.alibaba.com/product-detail/Swivel-carabiner-1305TN-D-in-black_1600450676860.html))
  **engraved with the Kanix wordmark/logo** (same engrave the
  [packaging/carabiner/](packaging/carabiner/) generator produces) and are
  assembled with **8 Chicago screws**
  ([B0FMKHYHX8](https://www.amazon.com/dp/B0FMKHYHX8)).
- The existing **Quick-Detach BioThane Heel Lead**
  (`quick-detach-biothane-heel-lead` in attachments.ts) is the Heel Leads
  line. It is **two parts joined by a cobra quick-release connector**: a 2 ft
  leash (carabiner at the collar, **cobra male** at the belt end —
  `scad/leash_jig_2ft_cobra_end.scad`) and a 9" **belt loop** (**cobra
  female** — `scad/leash_jig_belt_loop_9in.scad`). The belt loop is the part
  that loops onto the belt, so the **belt loop** is what's referenced as a
  belt *module*. The cobra is one purchased buckle split across the two
  parts. The strap spec models it as two variants (`leash` + `belt-loop`).

### Fabrication output (the bespoke engine)

Every bespoke line is eventually a **made-to-measure generator**, not just
a product page. The flow:

1. Customer enters **measurements** (e.g. neck size, leash length,
   receiver dimensions).
2. The generator outputs the **shop artifacts** needed to build that exact
   unit: **cut length(s)** of BioThane and a **hole template** (Chicago
   screw / hardware hole positions) for every piece.

This mirrors the [packaging/](packaging/) generators (one directory per
asset, each emitting fabrication-ready artifacts). Treat each bespoke
line's generator as a sibling concern: measurements in → cut list + hole
template out. The MVP pages do **not** implement the generator yet — they
capture the intent and the spec; the generator is a later increment. When
the generator lands, document it in [collars-leashes.md](collars-leashes.md)
and link it from the line's page.

### Parts catalog, cost analysis & AI sourcing

Parts, BOMs, and costing live under [`parts/`](parts/) at the repo root
(sibling to `packaging/`), each a self-contained node package
(`package.json` + `flake.nix`). There is **one shared catalog**, not a
package per line:

- **[`parts/parts-catalog/`](parts/parts-catalog/)** (public) — every part
  Kanix buys and builds with, as a **tree**. **Leaves** (`parts.js`) are
  purchased items — each rivet half, each Chicago-screw side, the NFC tag, a
  foot of BioThane by width, every carabiner/buckle, M5 hardware, filament —
  and carry an `id`, `unit` (each/foot/gram), `source`, `supplier`, an example
  listing, and an **example price**. **Assemblies** (`assemblies.js`) are things
  Kanix *builds* — products, variants, subassemblies, and composite hardware —
  and carry **no price of their own**: cost is `Σ(qty × component cost)`,
  resolved recursively by `tree.js`. Part `id`s match the `bespokeParts` catalog
  in `bespoke.ts`.
- **[`parts/cost-analysis/`](parts/cost-analysis/)** (generator) — consumes the
  catalog (`npm run generate` → `./output/`), validates the tree, rolls cost up
  from the leaves, and emits costed trees (JSON + readable report). Same input →
  artifact pattern as `packaging/`. Emits the repo's proof artifact
  (`output/run-summary.json`) and fails on an invalid tree or zero analyses.
  Computed costs are **generated, never hand-maintained**.
- **[`parts/sourcing-ai/`](parts/sourcing-ai/)** (ingest) — turns purchase
  records (PDF/image/text), supplier listing URLs, and free-form notes into
  **real landed costs** via Claude, and writes them to the private package.
  Only purchase records set a real cost, because only they carry freight.

**Why a tree, not a flat BOM.** A flat product→parts list forces two lies: an
assembled Chicago screw has to be hand-summed from its two halves (and rots
when a half's price changes), and the heel lead's **shared** cobra buckle has
to be zeroed out on one of its two pieces to avoid double-counting (making that
piece's standalone cost wrong). In the tree, `chicago-screw` is an assembly of
its halves, and the cobra hangs off the heel-lead *product* node above the two
pieces that share it — counted once, with neither piece lying.

**Secrecy contract — real costs are NEVER in this repo.** Every catalog part
carries only an **example price** (safe to publish; the public calculator uses
it). Our **real** costs, suppliers/SKUs, MOQs, lead times, and ordering notes
live in a **separate private package** keyed by the same part `id`s, checked out
at `parts/parts-costs-private/` (git-ignored at the repo root) and wired in as
an **optional dependency** of `parts/cost-analysis` — so a public `npm install`
(no repo access) still succeeds and runs in **EXAMPLE mode**, while an install
with access runs in **REAL mode**. REAL-mode output is git-ignored. Full
contract: [`parts/cost-analysis/PRIVATE-COSTS.md`](parts/cost-analysis/PRIVATE-COSTS.md).

**Landed cost, not sticker price.** `parts/sourcing-ai` allocates order-level
shipping/tax/fees across a purchase's lines (pro-rata by value, or by quantity
for bulk-dominated orders) and divides down to a true per-unit cost. That math
is **code, not prompt** ([`landed.js`](parts/sourcing-ai/landed.js), pure and
tested to reconcile to the cent) — the model reads documents, it never does our
money math. Part matching is **deterministic first** (id and recorded aliases),
with one batched model call only for novel supplier wording; proposed part ids
are checked against the catalog and rejected if unknown, and low-confidence rows
are **held for review, never stored**. Writing is opt-in (`--write`).

When adding a part: add a **leaf** to `parts.js` (stable `id`, never renamed)
or an **assembly** to `assemblies.js` (components only, never a price),
reference it from the relevant parent(s), put the **real** cost in the private
package (not the catalog), and re-run the generator. "Bespoke" stays a *product
attribute* only — do not use it as a directory or package name; parts, costing,
and sourcing live under `parts/`.

## No silent skips. Ever.

A gate that returns exit 0 with `executed: 0` is a **failure**, not a
success. It MUST be treated as a bug. Every gated script in this repo
emits a proof artifact (JSON with `status`, `executed`, and
`reason_if_zero` fields) under `test-logs/`. If a gate runs zero tests
and exits cleanly, the proof artifact exposes the lie and the enclosing
gate (`pre-pr`, `ci-local.sh`, CI workflow verify steps) refuses to pass.

See the [agent-framework proof-discipline
reference](../agent-framework/.claude/skills/spec-kit/reference/proof-discipline.md)
for the full protocol and
[specs/belt-editor/silent-failure-audit.md](specs/belt-editor/silent-failure-audit.md)
for the audit that motivated this rule.

### Adding a new attachment (SCAD → site → editor)

When adding a new 3D-printed accessory that should appear in the module
palette and be placeable on plates in the belt editor:

1. **Author the SCAD file** in `scad/` with the CC BY-NC-ND 4.0 license
   header. Use BOSL2 named anchors for bolt holes — the build extracts
   these into `.holes.json` files that the editor reads at runtime.
2. **Add the entry to
   [site/src/data/attachments.ts](site/src/data/attachments.ts)** — slug,
   name, description, category, scadFile, stlFile, holes (initially `[]` —
   populated at build time), and optional products/variants.
3. **Add a row** to the "Available Modules" table in `README.md`.
4. **Render STLs**: `cd site && npm run render` — this also generates the
   `.holes.json` sidecar files the editor needs for snap validation.
5. **Verify the site builds**: `cd site && npm run build`.
6. **The belt editor picks it up automatically** — `attachments.ts` is the
   source of truth for the palette. No separate editor registration step.

## Run `scripts/ci-local.sh` before pushing

This repo has four GitHub Actions workflows (`api-ci.yml`, `test.yml`,
`e2e.yml`, `deploy.yml`). To predict whether they'll pass **without**
pushing, run [scripts/ci-local.sh](scripts/ci-local.sh). It auto-re-execs
under `nix develop`, so you can invoke it from any shell.

**Default invocation** (covers everything CI can reasonably run locally):

```bash
scripts/ci-local.sh
```

This runs four jobs in sequence and writes a structured summary to
[test-logs/ci-local/summary.json](test-logs/ci-local/summary.json) plus
per-job logs at `test-logs/ci-local/<job>.log`:

| Job        | Mirrors                          | Notes                                   |
|------------|----------------------------------|-----------------------------------------|
| `api`      | api-ci.yml lint-typecheck-test   | `pnpm install --frozen-lockfile` + lint + typecheck + test |
| `security` | api-ci.yml security-scan         | Scopes scanners to `./api` (matches CI's `scan-ref: ./api`); non-gating like CI |
| `scad`     | test.yml test-scad               | OpenSCAD compile of every model         |
| `site`     | test.yml test-site / deploy.yml  | `npm ci && npm run build && npm test`   |

**Not run by default** (need running infra):

- `e2e` (Playwright) — needs the API on `:3000` and Astro on `:4321`.
  Start them, then `scripts/ci-local.sh --with e2e`.
- Patrol Flutter tests — need an Android emulator; use
  `scripts/e2e-launch-{admin,customer}.sh` manually.

To **demo** an app (not test it), use `nix run .#demo -- <admin|customer>`
— it brings up the full stack and launches the app in Chrome. See
[RUNBOOK.md](RUNBOOK.md#demo-the-apps).

**Useful flags**:

```bash
scripts/ci-local.sh --only api          # one job
scripts/ci-local.sh --only api,site     # comma-separated
scripts/ci-local.sh --skip security     # skip jobs
scripts/ci-local.sh --fast              # skip slow jobs (security)
scripts/ci-local.sh --with e2e          # include Playwright
scripts/ci-local.sh --json              # also print JSON summary to stdout
```

### Agent guidance

When an agent has finished a code change, **always run
`scripts/ci-local.sh` before pushing or opening a PR.** Parse
`test-logs/ci-local/summary.json` to decide pass/fail — the top-level
`overall` field is `"pass"` or `"fail"`, and each `jobs[].status` is
`"PASS"` or `"FAIL"`. If anything fails, read the corresponding
`jobs[].log` path for full output, fix the root cause, and re-run.

The `security` job mirrors CI's non-gating behavior (CI workflow uses
`|| true` on every scanner). Use `SECURITY_SCAN_STRICT=1
scripts/ci-local.sh --only security` for a stricter local pre-commit
gate.

### Proof-artifact rule

Every gated shell wrapper in this repo MUST emit a JSON proof artifact
under `test-logs/` with `status`, `executed`, and `reason_if_zero` fields.
A wrapper that exits 0 with `executed: 0` is a silent skip — treat it as
a bug, not a pass. Any new wrapper added to a gate chain must follow this
rule. See [specs/belt-editor/silent-failure-audit.md](specs/belt-editor/silent-failure-audit.md)
for the full audit and classification of every existing wrapper.

## Quick Start

> **Just want to see an app running?** `nix run .#demo -- customer` (or
> `admin`) brings up the whole stack and opens it in Chrome. Full details and
> troubleshooting: [RUNBOOK.md](RUNBOOK.md).

```bash
# 1. Enter the Nix dev shell (provides Node 22, pnpm, Flutter, PostgreSQL, etc.)
nix develop

# 2. Set up environment variables
cp .env.example .env
# Edit .env with real values (Stripe keys, DB URL, etc.)

# 3. Install API dependencies
cd api && pnpm install && cd ..

# 4. Start all services (PostgreSQL, SuperTokens, etc.)
process-compose up

# 5. Run the API dev server (in a separate terminal, from api/)
cd api && pnpm dev
```

## Project Structure

```
kanix/
├── api/             # Fastify + TypeScript backend (pnpm)
├── site/            # Astro marketing site with Three.js STL viewer
├── admin/           # Flutter admin dashboard app
├── customer/        # Flutter customer-facing app
├── scad/            # OpenSCAD 3D models (BOSL2 library)
├── deploy/          # NixOS + OpenTofu deployment configs
├── scripts/         # Dev scripts (security scan, SuperTokens setup, etc.)
├── stl/             # Rendered STL files
├── process-compose.yml  # Local dev orchestration (Postgres, SuperTokens)
├── flake.nix        # Root Nix flake (dev environment)
└── .env.example     # Environment variable template
```

## Available Scripts

### API (`api/`)

| Command               | Description                              |
|------------------------|------------------------------------------|
| `pnpm dev`            | Start dev server with hot reload (tsx)   |
| `pnpm build`          | Compile TypeScript to `dist/`            |
| `pnpm start`          | Run compiled server from `dist/`         |
| `pnpm test`           | Run Vitest tests                         |
| `pnpm test:watch`     | Run Vitest in watch mode                 |
| `pnpm test:coverage`  | Run tests with coverage                  |
| `pnpm lint`           | ESLint + Prettier check                  |
| `pnpm lint:fix`       | Auto-fix lint + format issues            |
| `pnpm format`         | Format code with Prettier                |
| `pnpm typecheck`      | Type-check without emitting              |
| `pnpm db:migrate`     | Run Liquibase DB migrations              |
| `pnpm db:rollback`    | Rollback last migration                  |

### Site (`site/`)

| Command           | Description                              |
|--------------------|------------------------------------------|
| `npm run dev`     | Start Astro dev server                   |
| `npm run build`   | Render STLs + build Astro site           |
| `npm run render`  | Render OpenSCAD models to STL            |
| `npm run test`    | Run link checker                         |
| `npm run preview` | Preview production build                 |

### Flutter Apps (`admin/`, `customer/`)

| Command              | Description                          |
|-----------------------|--------------------------------------|
| `flutter test`       | Run widget/unit tests                |
| `flutter run`        | Launch app on connected device       |
| `flutter build web`  | Build for web                        |
| `flutter analyze`    | Run Dart static analysis             |

### Root Scripts

| Command                        | Description                                  |
|---------------------------------|----------------------------------------------|
| `scripts/security-scan.sh`     | Run trivy, semgrep, gitleaks, npm audit       |
| `scripts/setup-supertokens.sh` | Download and configure SuperTokens locally    |
| `scripts/test-scad.sh`         | Test OpenSCAD models                          |
| `process-compose up`           | Start all local services (Postgres, SuperTokens) |

## Environment Setup

1. Copy `.env.example` to `.env`: `cp .env.example .env`
2. Fill in real values for services you need:
   - **DATABASE_URL** — PostgreSQL connection string (default works with `process-compose up`)
   - **STRIPE_SECRET_KEY** — from Stripe dashboard (`sk_test_…`)
   - **PUBLIC_STRIPE_PUBLISHABLE_KEY** — from Stripe dashboard (`pk_test_…`); `site/.env` is auto-synced from root `.env` by [scripts/sync-env.sh](scripts/sync-env.sh)
   - **STRIPE_WEBHOOK_SECRET** — managed by the listener scripts (see E2E section below); don't set manually
   - **STRIPE_TAX_ENABLED** — `true` or `false` for Stripe Tax
   - **SUPERTOKENS_API_KEY** / **SUPERTOKENS_CONNECTION_URI** — auth service
   - **EASYPOST_API_KEY** — shipping integration
   - **GITHUB_OAUTH_CLIENT_ID** / **GITHUB_OAUTH_CLIENT_SECRET** — contributor login
   - **LOG_LEVEL** — `DEBUG`, `INFO`, `WARN`, `ERROR`, or `FATAL`
   - **PORT** — API server port (default: 3000)

## Test Commands

| Platform    | Command                         | Working Directory |
|-------------|----------------------------------|-------------------|
| API         | `pnpm test`                     | `api/`            |
| API (watch) | `pnpm test:watch`               | `api/`            |
| Site        | `npm test`                      | `site/`           |
| Admin app   | `flutter test`                  | `admin/`          |
| Customer app| `flutter test`                  | `customer/`       |
| OpenSCAD    | `bash scripts/test-scad.sh`     | root              |
| Security    | `bash scripts/security-scan.sh` | root              |

## E2E Tests with Stripe

Tests that drive real Stripe payments (T096, T097, T104c, T104f) need a
`stripe listen` process forwarding webhooks to `localhost:3000/webhooks/stripe`.
Agents manage the listener lifecycle explicitly:

```bash
# Start (idempotent). Prints JSON {pid, secret, forward_to, log, reused}.
# Writes STRIPE_WEBHOOK_SECRET to root .env — restart the API after.
pnpm --dir api stripe:listen:start

# Stop (safe when nothing is running).
pnpm --dir api stripe:listen:stop
```

First-time setup:
1. Get test keys at https://dashboard.stripe.com/test/apikeys and set
   `STRIPE_SECRET_KEY` + `PUBLIC_STRIPE_PUBLISHABLE_KEY` in root `.env`.
2. Run `stripe login` once (opens a browser to pair the CLI with your account).

See [test/e2e/README.md](test/e2e/README.md) for the full agent workflow.

## Adding a New Attachment Checklist

1. Create the `.scad` file in `scad/` with the CC BY-NC-ND 4.0 license header; use BOSL2 named anchors for bolt holes
2. Add the attachment entry to `site/src/data/attachments.ts` (slug, name, description, category, scadFile, stlFile, holes: [], optional products/variants)
3. Add a row to the "Available Modules" table in `README.md`
4. Render STLs: `cd site && npm run render` (also generates `.holes.json` files)
5. Verify the site builds: `cd site && npm run build`
6. Run link checker: `cd site && npm test`
7. The belt editor palette picks up the new attachment automatically

## Pre-Push Checklist

1. All `.scad` files in `scad/` have a matching entry in `site/src/data/attachments.ts`
2. All attachments in `attachments.ts` have a matching row in the `README.md` table
3. STLs are rendered and present in `site/public/models/`
4. Site builds without errors
5. Link checker passes

## Tech Stack

- **API**: Fastify + TypeScript with Pino logging, Vitest tests
- **Site**: Astro with Tailwind CSS and Three.js STL viewer
- **Admin/Customer**: Flutter (Dart)
- **3D Models**: OpenSCAD with BOSL2 library
- **Database**: PostgreSQL with Liquibase migrations
- **Auth**: SuperTokens
- **Payments**: Stripe
- **Shipping**: EasyPost
- **Dev Environment**: Nix flake with process-compose for local services
- `site/src/data/attachments.ts` is the single source of truth for the attachment registry (replaces the former `modules.ts`)
- `site/src/lib/editor/types.ts` defines the Belt, Module, Slot, Mount, and AttachmentPlacement types used by the belt editor

## code-review-graph — always use the knowledge graph

This project has `code-review-graph` wired into its Nix devshell (pinned to
v2.3.2 via the spec-kit skill's flake). On every `nix develop`, the hook:
(1) merges `code-review-graph` into `.mcp.json` — MCP server on stdio;
(2) installs upstream Claude Code skills into `.claude/skills/`;
(3) registers a `PostToolUse` hook that runs `update` after every Edit/Write/Bash;
(4) starts a filesystem watcher so the graph stays fresh between Claude turns;
(5) the spec-kit runner additionally runs `code-review-graph update` at phase boundaries.

The graph is **always current** — trust it.

### Preferred workflow: MCP tools (token-efficient)

When MCP is available (Claude Code desktop/CLI with this `.mcp.json`), **always
start a graph-related task with `get_minimal_context_tool(task="…")`**. It
returns ~100 tokens with risk, communities, flows, and suggested next tools.

```text
get_minimal_context_tool(task="review diff")        # ALWAYS first — ~100 tokens
detect_changes_tool(detail_level="minimal")          # risk-scored impact
get_review_context_tool(base="main")                 # blast radius + source snippets
get_impact_radius_tool(base="main")                  # for PR-sized reviews
query_graph_tool(pattern="callers_of", target="foo") # symbol-specific walks
semantic_search_nodes_tool(query="rate limiter")     # find things by meaning
get_docs_section_tool(section_name="review-delta")   # fetch exact doc section
```

Full tool catalog (24 tools + 5 prompts): call
`get_docs_section_tool(section_name="commands")` — the upstream reference is
specifically designed for lazy section-fetch so you never load the whole doc.

### Upstream-provided skills (auto-installed in `.claude/skills/`)

| Skill | When to invoke |
|-------|----------------|
| `review-changes` | Review a diff with graph-backed blast radius analysis |
| `explore-codebase` | Navigate an unfamiliar area by graph topology |
| `refactor-safely` | Plan a refactor by walking impacted callers first |
| `debug-issue` | Trace a bug via the graph's dependency/flow edges |

### CLI fallback (when MCP is unavailable)

```bash
code-review-graph status                             # sanity check
code-review-graph detect-changes --since <base_sha>  # risk-scored diff impact
code-review-graph visualize --format svg -o /tmp/g.svg
```

### Rules of engagement

1. **Always call `get_minimal_context_tool` first.** It decides which subsequent
   tool to use and scopes everything to ≤800 tokens. Skipping it wastes context.
2. **Use `detail_level="minimal"`** on all subsequent calls unless you
   specifically need more detail. The tools default to verbose; be explicit.
3. **Query before you create.** Before adding a new function, module, or
   API route, use `semantic_search_nodes_tool` or `query_graph_tool` to check
   whether something similar exists. Duplicates are the #1 source of rot.
4. **Name real modules, not invented ones.** When writing plans, specs, or
   commit messages, reference paths/symbols that the graph confirms exist.
   If the graph doesn't know about it, it probably doesn't exist yet.
5. **Start reviews with `detect_changes_tool` / `get_review_context_tool`**,
   not a raw `git diff`. You get the blast radius, risk scores, and source
   snippets for the changed code all at once.
6. **If the graph says one thing and the code says another**, trust the
   code — but log a note (in `learnings.md` or a commit message) so the
   discrepancy gets investigated. Persistent mismatches indicate a bug.
7. **Never bypass the graph for "speed".** MCP queries are near-instant,
   `update` is sub-second. Skipping trades minutes now for hours later.

### State and troubleshooting

- **State directory**: `.code-review-graph/` (git-ignored). Contains the
  SQLite graph db (`graph.db`), watcher PID, install marker, and logs.
- **Reset**: `crg-stop` shell function kills the watcher/MCP. Delete
  `.code-review-graph/graph.db` to force a full rebuild.
- **Schema upgrade**: bumping the pinned version in the spec-kit flake
  clears `installed-v*` markers so the install hook re-runs on next entry.
- **DB lock**: SQLite WAL mode auto-recovers; only one build at a time.
- **Stale symbols**: if incremental update misses a rename,
  `code-review-graph build` forces a full rebuild (takes minutes).

**Full reference**: `.claude/skills/spec-kit/reference/code-review-graph.md`
(in the agent-framework checkout). Read it for MCP tool schemas, custom
exclude dirs, CI integration, and upgrade procedures.

## MCP debug servers — `mcp-browser` and `mcp-android`

The devshell provides two [nix-mcp-debugkit](https://github.com/mmmaxwwwell/nix-mcp-debugkit)
servers on PATH, wired into [.mcp.json](.mcp.json). These let the agent
interact with running apps directly — take screenshots, click UI elements,
read the accessibility tree — rather than inferring from stack traces or
handing the wheel back to the user.

**Launch requirement**: Claude Code must be started from inside `nix
develop`, or the `mcp-*` binaries won't be on PATH and the tools won't
appear. If you don't see `mcp__mcp-browser__*` tools in your session,
exit and re-launch from `nix develop`.

### `mcp-browser` (Playwright + Chromium)

Use it for **any Astro/site work**: belt editor UI, `/loadouts/*` pages,
`/lines/*` pages, hydration bugs, or verifying a change actually renders.
The root [CLAUDE.md](CLAUDE.md) system instructions say frontend changes
must be tested in a browser before reporting done — this is the tool.

- Preflight: `mcp-browser --check` (verifies `PLAYWRIGHT_BROWSERS_PATH`
  and that Chromium launches).
- Dev server: `cd site && npm run dev` (Astro on `:4321`).
- Token efficiency: `MCP_PREFER_SNAPSHOT=1` and
  `MCP_BROWSER_NO_AUTO_SCREENSHOT=1` are set in `.mcp.json`. Screenshots
  are opt-in per call. Don't request one unless you actually need pixels.

### `mcp-android` (ADB + emulator)

Use it for **admin/customer Flutter app work**. Interactive debugging is
distinct from the Patrol E2E suite (`scripts/e2e-launch-{admin,customer}.sh`,
run via `scripts/ci-local.sh --with e2e`) — Patrol is for automated
regression, `mcp-android` is for iterative UI development.

- Preflight: `mcp-android --check` (verifies `adb` and reports connected
  devices).
- Start emulator first: `start-emulator` (or `start-emulator --no-wait`).
  Without a running emulator, every `mcp-android` call fails.
- App selection: `.mcp.json` pins `ANDROID_BUILD_ROOT=admin`. Change it
  to `customer` when working on the customer app (both apps can't be
  driven simultaneously through one MCP session).
- Token efficiency: `MCP_PREFER_SNAPSHOT=1` and
  `MCP_ANDROID_DEFAULT_NO_VISION=1` are set in `.mcp.json`.

### When NOT to use these

- Automated test suites — use Playwright/Patrol, not the debug servers.
- Read-only questions like "what does this component render?" — read the
  source; don't spin up a browser.
- iOS work — `mcp-ios` exists in nix-mcp-debugkit but is macOS-only and
  not wired here.
