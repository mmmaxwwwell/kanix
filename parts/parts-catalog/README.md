# Kanix parts catalog (public)

The single source of truth for **every part Kanix buys and builds with**, as a
**tree**: priced leaves (the things we purchase) and the assemblies built from
them (the things we make).

> **Prices here are examples, not our cost.** Our real costs live in a
> **separate private package** (see
> [`../cost-analysis/PRIVATE-COSTS.md`](../cost-analysis/PRIVATE-COSTS.md)), fed
> by the [AI sourcing ingest](../sourcing-ai/). The public cost calculator uses
> these example prices; only a machine with the private package computes real
> numbers.

## The tree

A **leaf** is something you can put in a shopping cart on its own — a Chicago
screw post, a foot of BioThane, a gram of filament. It carries a price.

An **assembly** is something built from other nodes. It carries **no price of
its own**; its cost is `Σ(quantity × component cost)`, resolved recursively down
to the leaves.

```
quick-detach-biothane-heel-lead          $17.84   product
├── heel-lead-leash-2ft                   $7.02   subassembly
│   ├── biothane-strap (25mm) × 2.6 ft    $2.86   leaf
│   ├── swivel-carabiner-1305tn-d × 1     $3.20   leaf
│   └── chicago-screw × 8                 $0.96   assembly
│       ├── chicago-screw-post × 1        $0.06   leaf
│       └── chicago-screw-cap  × 1        $0.06   leaf
├── heel-lead-belt-loop-9in               $1.82   subassembly
│   └── …
└── cobra-buckle × 1                      $9.00   leaf
```

### Why a tree and not a flat BOM

A flat "product → list of parts" model forces two lies, and both showed up in
practice:

1. **Composite hardware gets priced twice.** An assembled Chicago screw is a
   post plus a cap. A flat catalog lists all three and hand-sums the third — so
   the sum silently rots the moment a half's price changes.
2. **Shared hardware has to be faked.** The quick-detach heel lead is two
   physical pieces that split **one** purchased cobra buckle. A flat model has
   to zero the buckle out on one piece to avoid double-counting, which makes
   that piece's standalone cost wrong.

The tree fixes both. `chicago-screw` is an assembly of its two halves, so its
cost is computed and can never drift. The cobra buckle hangs off the heel-lead
**product** node, above the two pieces that share it — counted exactly once,
with neither piece lying about what it costs on its own.

## Files

| File | What |
|------|------|
| [`parts.js`](parts.js) | **Leaves.** Every purchased part: `id`, `name`, `category`, `unit` (each/foot/gram), `source`, `supplier`, `exampleUrl`, `exampleCostCents` (or per-`variant` prices). |
| [`assemblies.js`](assemblies.js) | **Interior nodes.** Products, variants, subassemblies, and composite hardware — each a list of `{ref, qty, variant?}` components. No prices. |
| [`tree.js`](tree.js) | Resolution and roll-up: `resolve`, `costTree`, `flatten`, `validate`, `roots`. |
| [`index.js`](index.js) | Public exports. |

## API

```js
import { costTree, flatten, roots, validate } from "kanix-parts-catalog";

validate();                 // [] when the tree is sound; dangling refs / cycles otherwise
roots();                    // every costable product and variant

const tree = costTree("quick-detach-biothane-heel-lead");
tree.totalCents;            // 1784 — read the total at ANY depth
tree.children[0].unitCents; //  702 — the leash piece, standalone and truthful

flatten(tree);              // the shopping list: purchased parts, aggregated
                            // across every branch (14 screw posts, not 8 and 6)
```

`costTree` takes a `unitCost(partId, variant)` callback, so the caller decides
whether leaves are priced from the public example prices or the private real
ones. The tree never knows which it got — that is what keeps real costs out of
this repo.

## How it fits the rest of the repo

- **Part `id`s match** the `bespokeParts` catalog in
  [`site/src/data/bespoke.ts`](../../site/src/data/bespoke.ts). This package is
  the superset that adds `unit`, example prices, and belt-system parts.
- **Quantities** for BioThane products mirror the parametric strap model
  ([`site/src/lib/strap/model.ts`](../../site/src/lib/strap/model.ts)) —
  `cutLengthMm` ÷ 304.8 and `counts.chicagoScrews`. When the model's numbers
  change, update the matching assembly here.
- The [cost-analysis generator](../cost-analysis/) consumes this package and
  emits costed trees; the [AI sourcing ingest](../sourcing-ai/) writes real
  landed costs into the private package keyed by these same `id`s.

## Adding to the catalog

**A new purchased part** → add a leaf to `parts.js` with a stable `id`, `unit`,
`source`, `supplier`, `exampleUrl`, and `exampleCostCents` (or `variants`).

**A new thing we build** → add an assembly to `assemblies.js` listing its
components. Never give it a price; the tree computes one.

Then reference it from the relevant parent(s), put any **real** cost in the
private package (never here), and re-run
[`../cost-analysis`](../cost-analysis/) to verify — it validates the whole tree
before costing anything, so a dangling reference or a cycle fails loudly.

**Never rename an `id`.** It is the join key to assemblies, to the private costs
package, and to `bespoke.ts`.
