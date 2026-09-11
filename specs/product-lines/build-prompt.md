# Continuation prompt — build the site for the new product lines

Paste the section under **PROMPT** to a fresh Claude Code session in this
repo to continue the work. Everything it needs is already captured in the
version-controlled intent files; this prompt points at them and defines the
MVP scope and acceptance criteria.

## Background (already done — do not redo)

The product catalog was restructured around **six top-level product lines**
as the site's organizing spine. The intent is fully captured in:

- [CLAUDE.md](../../CLAUDE.md) → "Product lines (the site's organizing
  spine)" — the authoritative spec: the six lines, the two families
  (printed/open-source vs. bespoke BioThane), the data model, the bespoke
  shared spec, the fabrication-output engine, the node-package +
  cost-analysis-generator architecture, and the purchase-flow/MVP status.
- [lines.md](../../lines.md) — authoring source for the line spine.
- [collars-leashes.md](../../collars-leashes.md) — authoring source for the
  bespoke products + parts/cost/BOM.

The six lines: **Belt System** (printed/open-source — the existing
modules/loadouts/editor, untouched), **Leashes**, **Heel Leads**, **Flat
Collars**, **Martingale Collars**, **E-Collar Straps** (the last five are
bespoke BioThane).

## Existing code to mirror / reuse (read before building)

- [site/src/data/loadouts.ts](../../site/src/data/loadouts.ts) and
  [site/src/data/attachments.ts](../../site/src/data/attachments.ts) — the
  data-shape + helper conventions to follow (typed records, single source
  of truth, JSDoc on fields).
- [site/src/pages/index.astro](../../site/src/pages/index.astro) — the
  homepage; section + card patterns to reuse, and where lines must lead.
- [site/src/components/Header.astro](../../site/src/components/Header.astro)
  — nav; add the lines entry here.
- [site/src/pages/loadouts/[slug].astro](../../site/src/pages/loadouts/[slug].astro)
  — dynamic-page pattern for per-line / per-product pages.
- [packaging/](../../packaging/) and
  [packaging/README.md](../../packaging/README.md) — the
  one-directory-per-asset node-package + generator pattern the bespoke
  packages and cost-analysis generator must mirror.

---

## PROMPT

> Build the MVP site for the new product lines. The full spec and intent are
> already written — read them first and treat them as authoritative:
> CLAUDE.md's "Product lines (the site's organizing spine)" section,
> `lines.md`, and `collars-leashes.md`. Do not re-derive the taxonomy; do
> not touch the Belt System line's existing module/loadout/editor framing.
>
> Build in this order, smallest correct thing first (pages improve
> incrementally — do not block the MVP on the configurator, checkout, the
> bespoke node packages, or the cost-analysis generator):
>
> 1. **Line spine data** — create `site/src/data/lines.ts` from `lines.md`:
>    a typed `ProductLine[]` (id/slug, name, family: `'printed' | 'bespoke'`,
>    tagline, description, member product slugs and/or surface links). Follow
>    the typing + JSDoc conventions in `attachments.ts`/`loadouts.ts`. This is
>    the single source of truth the pages read.
> 2. **Bespoke product data** — create `site/src/data/bespoke.ts` from
>    `collars-leashes.md`: typed records for the five bespoke products
>    (slug, lineSlug, name, tagline, description, madeToOrder, options,
>    lengths where applicable, and a parts/BOM list referencing the parts
>    ids). Keep the shared bespoke spec (BioThane from buckleguy.com;
>    quick-release + adjustable for collars/straps; Kanix-engraved swivel
>    carabiner 1305TN-D + 8 Chicago screws for leashes/heel leads) as
>    structured data, not prose duplicated per product.
> 3. **Pages** — `/lines/` overview (cards for all six lines, visually
>    separating the printed family from the bespoke family) and
>    `/lines/[slug]/` per line. For bespoke products, `/gear/[slug]/` detail
>    pages (MVP copy + spec list + a placeholder "Request yours / Configure"
>    CTA; mark configurator→checkout as the next increment). The Belt System
>    line page links out to the existing `/#modules`, `/#loadouts`, and
>    `/belt-editor/` surfaces rather than duplicating them.
> 4. **Homepage + nav** — make the homepage lead with the six lines (a
>    "Shop by line" section near the top), and add a "Shop"/"Lines" entry to
>    `Header.astro` pointing at `/lines/`. Keep the existing belt-system
>    sections below.
> 5. **Verify** — `cd site && npm run build` (inside `nix develop`), then
>    `scripts/ci-local.sh --only site`. Parse
>    `test-logs/ci-local/summary.json`; both must pass. Fix root causes, not
>    symptoms.
>
> Out of scope for this MVP (capture as TODOs/links only, do not implement):
> the bespoke `bespoke/<line>/` node packages, the cost-analysis generator,
> the made-to-measure fabrication generator (cut lengths + hole templates),
> and Stripe checkout / made-to-order SKUs.
>
> When done, summarize what you built, list the files added/changed, and
> note the exact next increments (node packages → cost-analysis generator →
> configurator → checkout).

---

## Acceptance criteria

- [ ] `site/src/data/lines.ts` exists, typed, matches `lines.md` (6 lines).
- [ ] `site/src/data/bespoke.ts` exists, typed, matches `collars-leashes.md`
      (5 bespoke products with options/lengths + parts/BOM).
- [ ] `/lines/` and `/lines/[slug]/` render for all six lines; printed vs.
      bespoke families are visually distinct.
- [ ] `/gear/[slug]/` renders for all five bespoke products with the spec
      and a placeholder CTA.
- [ ] Homepage leads with the lines; nav links to `/lines/`.
- [ ] Belt System line reuses existing surfaces (no duplication, no change
      to its open-source framing).
- [ ] `cd site && npm run build` passes; `scripts/ci-local.sh --only site`
      reports `site` PASS in `test-logs/ci-local/summary.json`.
- [ ] No bespoke costs hard-coded in the site — costs come from the (future)
      generator; the MVP shows spec, not computed price.

## Next increments (after this MVP)

1. `bespoke/<line-slug>/` node packages: parts + unit costs + BOM, one
   directory per line (mirror `packaging/`).
2. Cost-analysis generator that consumes the node packages → cost-breakdown
   artifacts (JSON + readable report) under each package's `output/`.
3. Made-to-measure fabrication generator: measurements in → cut lengths +
   hole templates out.
4. Configurator → Stripe checkout; made-to-order SKUs in the API catalog.
