#!/usr/bin/env bash
# Run every asset generator in sequence. Each dir is self-contained with its
# own flake + node_modules, so we enter each dev shell separately.
set -euo pipefail

cd "$(dirname "$0")"

ASSETS=(business-card sticker tape box carabiner leash-jigs)

for asset in "${ASSETS[@]}"; do
  echo
  echo "=== building $asset ==="
  pushd "$asset" >/dev/null
  if [ ! -d node_modules ]; then
    nix develop --command npm install
  fi
  nix develop --command npm run generate
  popd >/dev/null
done

# The material-cost generator is a sibling concern (parts/, not packaging/): it
# consumes the parts catalog + BOMs and emits cost analyses. Runs in EXAMPLE
# mode here (public prices); REAL mode only when the private costs package is
# present. See parts/cost-analysis/PRIVATE-COSTS.md.
echo
echo "=== building cost-analysis (parts/) ==="
pushd ../parts/cost-analysis >/dev/null
if [ ! -d node_modules ]; then
  nix develop --command npm install
fi
nix develop --command npm run generate
popd >/dev/null

echo
echo "Done. Outputs in packaging/<asset>/output/ and parts/cost-analysis/output/"
