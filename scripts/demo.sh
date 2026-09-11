#!/usr/bin/env bash
# demo.sh — One-command demo of a Kanix Flutter app in Chrome.
#
# Brings up the full stack and launches a Flutter client in Chrome:
#   1. process-compose services (Postgres + SuperTokens), health-gated
#   2. the API dev server on :3000, waited for
#   3. the chosen Flutter app (customer|admin) via `flutter run -d chrome`
#
# Everything it starts, it stops: on exit (Ctrl-C or `q` in the Flutter
# console) the API and process-compose stack are torn down.
#
# Usage:
#   scripts/demo.sh                 # customer app (default)
#   scripts/demo.sh admin           # admin app
#   scripts/demo.sh customer --port 5000
#   scripts/demo.sh admin --ui-only # skip API + services, UI only
#
# Auto-re-execs under `nix develop` so it works from any shell.
set -euo pipefail

# ---- locate repo root & re-exec under nix develop --------------------------
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [ -z "${IN_NIX_SHELL:-}" ] && command -v nix >/dev/null 2>&1; then
  exec nix develop "$ROOT" --command bash "${BASH_SOURCE[0]}" "$@"
fi

# ---- parse args -----------------------------------------------------------
APP="customer"
WEB_PORT="5000"
UI_ONLY=0
API_BASE_URL="${API_BASE_URL:-http://localhost:3000}"

while [ $# -gt 0 ]; do
  case "$1" in
    customer|admin) APP="$1"; shift ;;
    --port) WEB_PORT="$2"; shift 2 ;;
    --ui-only) UI_ONLY=1; shift ;;
    -h|--help) grep '^#' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown arg: $1" >&2; exit 2 ;;
  esac
done

if [ ! -d "$ROOT/$APP" ]; then
  echo "FAIL: app directory '$APP' not found." >&2; exit 1
fi

# ---- cleanup: tear down whatever we started -------------------------------
API_PID=""
PC_UP=0
cleanup() {
  echo
  echo "==> Shutting down demo…"
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
  if [ "$PC_UP" -eq 1 ]; then
    process-compose down >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM

# ---- backend (skipped with --ui-only) -------------------------------------
if [ "$UI_ONLY" -eq 0 ]; then
  [ -f .env ] || { echo "==> No .env found; copying .env.example"; cp .env.example .env; }

  echo "==> Starting services (Postgres + SuperTokens) via process-compose…"
  process-compose up --detached --tui=false >/dev/null 2>&1
  PC_UP=1

  echo -n "==> Waiting for SuperTokens (:3567)"
  for _ in $(seq 1 60); do
    if curl -fsS http://127.0.0.1:3567/hello >/dev/null 2>&1; then echo " ✓"; break; fi
    echo -n "."; sleep 2
  done

  echo "==> Installing API deps (if needed) and starting API on :3000…"
  ( cd api && [ -d node_modules ] || pnpm install --frozen-lockfile )
  ( cd api && pnpm dev ) &
  API_PID=$!

  echo -n "==> Waiting for API (:3000)"
  for _ in $(seq 1 60); do
    if curl -fsS "$API_BASE_URL/health" >/dev/null 2>&1 \
       || curl -fsS "$API_BASE_URL" >/dev/null 2>&1; then echo " ✓"; break; fi
    echo -n "."; sleep 1
  done
else
  echo "==> --ui-only: skipping services and API (API calls will error)."
fi

# ---- launch the Flutter app in Chrome -------------------------------------
echo "==> Launching '$APP' in Chrome on http://localhost:$WEB_PORT …"
echo "    (press 'q' in this console, or Ctrl-C, to stop everything)"
cd "$ROOT/$APP"
[ -d .dart_tool ] || flutter pub get

exec flutter run -d chrome \
  --web-port "$WEB_PORT" \
  --dart-define=API_BASE_URL="$API_BASE_URL"
