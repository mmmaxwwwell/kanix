# Private costs package — the secret half

Kanix's **real** part costs, real suppliers/SKUs, ordering notes, MOQs, and
lead times are a trade secret. They **must never live in this (public) repo.**
They live in a **separate private package** that the
[cost-analysis generator](generate.js) loads at generate time.

- **Public repo** (this one): the [parts catalog](../parts-catalog/) with
  `exampleCostCents` for every part. Safe to publish. The public cost
  calculator uses these example numbers.
- **Private package** (separate repo/checkout): the real numbers, keyed by the
  same part `id`s. Consumed by the generator to produce **real** cost analyses.

The generator runs in **EXAMPLE mode** by default (public prices) and flips to
**REAL mode** only when the private package resolves. Real-mode output is
written under `output/` which is **git-ignored** — real costs never get
committed.

## The contract

The private package is an ES module. It must export **`realCosts`** and may
export **`partMeta`**:

```js
// kanix-parts-costs-private/index.js  (in a SEPARATE PRIVATE repo)

// Real unit cost in cents, keyed by the SAME part id as parts-catalog/parts.js.
// - number            → the part's unit cost (part.unit: each / foot / gram).
// - { [variantId]: n } → per-variant unit cost for variant-priced parts
//                        (biothane-strap widths, quick-release-buckle finishes).
export const realCosts = {
  "biothane-strap": { "19mm": 78, "25mm": 96 },
  "chicago-screw": 9,
  "swivel-carabiner-1305tn-d": 210,
  "cobra-buckle": 640,
  "quick-release-buckle": { "zinc-black": 190, "zinc-silver": 190, "cobra-black": 610, "aluminum-black": 470 },
  "nfc-tag": 28,
  "petg-filament": 2,
  // …one entry per part you've actually sourced. Parts you HAVEN'T priced fall
  //  back to the catalog's example cost automatically.
};

// Optional per-part business notes — shown in the REAL-mode report only.
export const partMeta = {
  "swivel-carabiner-1305tn-d": {
    supplier: "Shenzhen … (Alibaba)",
    sku: "1305TN-D-BLK",
    moq: 500,
    leadTimeDays: 35,
    orderNote: "Engrave setup is a one-time NRE; reorder ≥500 for the tier price.",
  },
  "biothane-strap": {
    supplier: "BuckleGuy",
    moq: 1, // per-foot off the roll
    leadTimeDays: 5,
    orderNote: "Buy the 100 ft roll for the break; color runs limited.",
  },
};
```

### Rules

1. **Keys are part `id`s** from [`parts-catalog/parts.js`](../parts-catalog/parts.js).
   A key that isn't a known part is ignored; a part you don't price falls back
   to its `exampleCostCents`.
2. **Units match the catalog.** A `realCosts` value is priced in the part's
   `unit` (`each` / `foot` / `gram`) — same as the example price it overrides.
3. **Variant-priced parts** (those with `variants` in the catalog) take an
   object `{ [variantId]: cents }`. A bare number also works and applies to
   every variant.
4. **Nothing secret in this repo.** The private package lives elsewhere. If you
   ever check it out beside the catalog, the catalog `.gitignore` blocks the
   `parts-costs-private/` and `*.secret.json` paths as a safety net.

## Populating it — the AI sourcing ingest

You do not hand-type these numbers. [`parts/sourcing-ai/`](../sourcing-ai/)
reads the documents you already have and writes the costs for you:

```bash
cd parts/sourcing-ai
node cli.js extract --receipt ~/invoices/buckleguy-2026-07.pdf          # preview
node cli.js extract --receipt ~/invoices/buckleguy-2026-07.pdf --write  # store
```

It extracts the line items, matches them to catalog part `id`s, allocates
order-level shipping and tax across them, and stores **landed** unit costs —
what the part cost once freight is counted, which is usually well above the
sticker price. Two files result inside the private package:

| File | Role |
|------|------|
| `sourcing/observations.json` | Append-only log of every extraction, with provenance — the source of truth |
| `real-costs.generated.json` | `realCosts` derived from that log. **Generated** — never hand-edit |

`index.js` merges the generated map with a hand-maintained `overrides` object,
and **overrides win**. Use them for costs no receipt will ever show: a
negotiated price not yet invoiced, an amortised tooling charge, a correction to
a misread document.

Only **purchase records** set a real cost. Supplier listings and free-form notes
are recorded in the log — useful for price drift and for parts not yet bought —
but an asking price is not what something cost, and the tool will not present it
as one.

## Pointing the generator at it

The private package is a **separate private git repo**, wired in as an
**optional dependency** of `parts/cost-analysis` (see its `package.json`):

```jsonc
"optionalDependencies": {
  "kanix-parts-costs-private": "git+ssh://git@github.com/mmmaxwwwell/kanix-parts-costs-private.git"
}
```

Because it's *optional*, a public checkout with no access to the private repo
still installs cleanly — npm skips it and the generator runs in EXAMPLE mode.
With access, `npm install` clones it and the generator runs in REAL mode:

```bash
cd parts/cost-analysis
npm install        # pulls the private repo if you have access, skips it if not
npm run generate   # REAL mode when installed, EXAMPLE mode when not
```

Resolution priority (first that resolves wins):

1. **Installed `kanix-parts-costs-private` package** — the optional dependency
   above. This is the normal path.
2. **`KANIX_PRIVATE_COSTS`** — absolute path to the package entry (escape hatch
   for a local checkout you didn't install as a dep):
   ```bash
   KANIX_PRIVATE_COSTS=/path/to/kanix-parts-costs-private/index.js npm run generate
   ```
3. **Sibling checkout** — `parts/parts-costs-private/index.js`. Auto-detected.
4. **None** → EXAMPLE mode.

The mode is printed on stdout and recorded in `output/cost-analysis.json`
(`"mode": "real" | "example"`).
