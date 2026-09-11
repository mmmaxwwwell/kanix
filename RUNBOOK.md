# Kanix Runbook

Operational how-tos for running, demoing, and troubleshooting the Kanix
platform locally. Written for both humans and agents. For architecture and
conventions, see [CLAUDE.md](CLAUDE.md); for the SDD workflow, see the
`specs/` directory.

## Table of contents

- [Demo the apps](#demo-the-apps) — one-command launch of a Flutter client
- [Manual app run](#manual-app-run) — the underlying `flutter run` steps
- [E2E tests with Stripe](#e2e-tests-with-stripe)
- [Patrol / emulator E2E](#patrol--emulator-e2e)
- [Troubleshooting](#troubleshooting)

---

## Demo the apps

The Kanix customer and admin apps are Flutter apps that ship as web/PWA
targets. The fastest way to see either one running is the demo launcher,
which brings up the full stack (Postgres + SuperTokens + API) and opens the
app in Chrome, then tears everything down when you quit.

### One command

From the **repo root**:

```bash
nix run .#demo                      # customer app + full backend
nix run .#demo -- admin             # admin app + full backend
nix run .#demo -- admin --ui-only   # admin UI only, no backend (fastest)
nix run .#demo -- --help
```

> The `--` separates `nix run` flags from arguments passed to the demo.

Equivalent direct invocation (auto-re-execs under `nix develop`, so it works
from any shell):

```bash
scripts/demo.sh                 # customer (default)
scripts/demo.sh admin
scripts/demo.sh customer --port 5000
scripts/demo.sh admin --ui-only
```

### What it does

1. Re-execs under `nix develop` if needed (same pattern as `ci-local.sh`).
2. Copies `.env.example` → `.env` if you don't have one.
3. `process-compose up --detached` for Postgres + SuperTokens, then waits
   for SuperTokens `:3567/hello` to report healthy.
4. `pnpm install` (only when `node_modules` is missing) + `pnpm dev` for the
   API, then waits for `:3000`.
5. `flutter run -d chrome` on the chosen app, wired to the API via
   `--dart-define=API_BASE_URL`.

### Teardown

An `EXIT`/`INT`/`TERM` trap kills the API and runs `process-compose down`.
Press **`q`** in the Flutter console (or **Ctrl-C**) to stop everything. The
script only tears down what it started.

### Flags

| Flag | Effect |
|------|--------|
| `customer` \| `admin` | Which app to launch (default: `customer`) |
| `--port <n>` | Chrome web port (default: `5000`) |
| `--ui-only` | Skip services + API; launch UI only (API calls will error) |
| `-h`, `--help` | Print usage |

Set `API_BASE_URL=…` in the environment to point at a non-default API.

### Caveats

- **Run from the repo root.** `nix run .#demo` resolves the script via
  `$PWD`, so it must be invoked from the project root.
- **First run is slow** — `flutter pub get` plus the initial web compile take
  a minute or two.
- **Checkout demo** needs Stripe. The customer app's Stripe flow additionally
  requires the webhook listener (`pnpm --dir api stripe:listen:start`) and an
  API restart to pick up the session secret. See
  [E2E tests with Stripe](#e2e-tests-with-stripe). The demo script does not
  start the listener automatically.
- **This is the PWA target.** `flutter run -d chrome` is exactly the web
  build shipped as a PWA, so a clean demo doubles as a PWA smoke test.

---

## Manual app run

If you'd rather run an app by hand (e.g. to pass extra `--dart-define`s or
use `web-server` instead of Chrome):

```bash
cd customer            # or: cd admin
nix develop            # provides the Flutter SDK
flutter pub get        # first time only
flutter run -d chrome --dart-define=API_BASE_URL=http://localhost:3000
```

- `-d web-server` instead of `-d chrome` prints a plain URL you can open in
  any browser or on another machine — nicer for demoing the PWA.
- The customer app reads the Stripe publishable key at runtime from
  `GET /api/customer/stripe/config`, falling back to
  `--dart-define=STRIPE_PUBLISHABLE_KEY=pk_test_…`. See
  [customer/README.md](customer/README.md).

Backend the apps expect (started automatically by the demo launcher):

```bash
nix develop                          # root devshell
cp .env.example .env                 # fill in Stripe test keys for checkout
process-compose up                   # Postgres + SuperTokens
cd api && pnpm install && pnpm dev   # API on :3000 (separate terminal)
```

---

## E2E tests with Stripe

Tests that drive real Stripe payments (T096, T097, T104c, T104f) need a
`stripe listen` process forwarding webhooks to
`localhost:3000/webhooks/stripe`. Manage the listener lifecycle explicitly:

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
2. Run `stripe login` once (opens a browser to pair the CLI).

See [test/e2e/README.md](test/e2e/README.md) for the full agent workflow.

---

## Patrol / emulator E2E

Patrol Flutter tests need an Android emulator (they exercise the native
build, not the web/PWA target the demo launcher uses):

```bash
scripts/e2e-launch-admin.sh       # cold-start admin app on a running emulator
scripts/e2e-launch-customer.sh    # cold-start customer app on a running emulator
```

Use `start-emulator` (from the devshell) to boot the AVD first. These are the
manual, native-target path — for a quick look at the UI, prefer
[Demo the apps](#demo-the-apps) instead.

---

## Troubleshooting

| Symptom | Likely cause / fix |
|---------|--------------------|
| Demo hangs at "Waiting for SuperTokens" | Postgres/SuperTokens didn't come up. Check `process-compose attach` or `.dev/` logs; ensure ports 5432/3567 are free. |
| Demo hangs at "Waiting for API" | API failed to start. Run `cd api && pnpm dev` directly to see the error; check `.env` DB/SuperTokens values. |
| App loads but every call 401s / errors | API not reachable from the browser, or wrong `API_BASE_URL`. Confirm `:3000` is up; re-run without `--ui-only`. |
| Checkout fails with webhook errors | Stripe listener not running or API not restarted after `stripe:listen:start`. See [E2E tests with Stripe](#e2e-tests-with-stripe). |
| `flutter run` slow / stalls on first launch | Normal — initial `pub get` + web compile. Wait it out. |
| `nix run .#demo` "file not found" | Run it from the repo root (`$PWD`-relative). |
