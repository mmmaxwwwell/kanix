// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// parts.js — the PUBLIC Kanix parts catalog: the LEAF nodes of the parts tree.
//
// One entry per distinct physical thing Kanix BUYS: each side of a Chicago
// screw, each rivet half, the NFC tag, a foot of BioThane, each carabiner,
// each buckle, every M5 cap screw, a gram of filament. This is the single
// source of truth for *what a part is, where it comes from, and an EXAMPLE
// price* — nothing here is our real cost.
//
// ── Leaves vs. assemblies ────────────────────────────────────────────────────
// The catalog is a TREE. A leaf is a purchased part and carries a price (this
// file). An assembly is a thing BUILT from other nodes and carries no price of
// its own — its cost rolls up from its components (`assemblies.js`). So an
// assembled Chicago screw is not a leaf: it is `chicago-screw-post` plus
// `chicago-screw-cap`, and its cost is computed, never transcribed. Resolution
// and roll-up live in `tree.js`.
//
// Rule of thumb: if you can put it in a shopping cart on its own, it is a leaf
// here. If you make it by combining other things, it is an assembly.
//
// ── The secrecy contract ─────────────────────────────────────────────────────
// Our real costs are a trade secret and must NEVER live in this (public) repo.
// So every part carries only `exampleCostCents` — a plausible, publishable
// placeholder the public cost calculator uses. Our real sourcing (actual
// prices, the specific supplier/SKU we buy from, MOQ, lead times, ordering
// notes) lives in a SEPARATE PRIVATE package that mirrors these `id`s. The
// cost-analysis generator (`parts/cost-analysis/`) reads the private package
// when present and falls back to these example prices when it isn't — so the
// public build always produces safe, example-priced analyses, and only a
// machine with the private package checked out computes real numbers.
//
// See `parts/cost-analysis/PRIVATE-COSTS.md` for the private package's
// schema and the `id` contract.
//
// ── Units ────────────────────────────────────────────────────────────────────
// `unit` is the quantum a BOM quantity is expressed in and the quantum
// `exampleCostCents` is priced in:
//   - "each"      → discrete hardware (a screw, a rivet, a buckle, an NFC tag).
//   - "foot"      → BioThane strap, priced per linear foot at a given width.
//   - "gram"      → 3D-print filament, priced per gram of deposited material.
// A part may declare `variants` (e.g. BioThane widths, buckle finishes) when
// the same part id is bought in a few discrete flavours at different prices;
// a BOM line then names the part id plus an optional `variant`.

/**
 * @typedef {Object} PartVariant
 * @property {string}  id            Variant id (unique within the part).
 * @property {string}  label         Human label (e.g. `19 mm / ¾"`).
 * @property {number}  exampleCostCents  EXAMPLE price for this variant, in the
 *                                    part's `unit`. Placeholder — not our cost.
 * @property {string} [exampleUrl]   Example listing for this specific variant.
 */

/**
 * @typedef {Object} Part
 * @property {string}  id            Stable slug. The join key to the private
 *                                   costs package and to BOM lines. Never rename.
 * @property {string}  name          Human name.
 * @property {"biothane"|"hardware"|"fastener"|"buckle"|"electronic"|"filament"} category
 * @property {"each"|"foot"|"gram"}  unit
 * @property {string}  source        Where this class of part comes from
 *                                   (supplier/brand), described publicly.
 * @property {string} [supplier]     The named supplier/marketplace.
 * @property {string} [exampleUrl]   An EXAMPLE public listing (not necessarily
 *                                   the one we actually buy from — that's private).
 * @property {number} [exampleCostCents]  EXAMPLE price in the part's `unit`.
 *                                   Omitted when the part is variant-priced.
 * @property {PartVariant[]} [variants]   Discrete flavours bought at different
 *                                   prices (BioThane widths, buckle finishes).
 * @property {string} [notes]        Public-safe notes about the part.
 */

/** @type {Part[]} */
export const parts = [
  // ── BioThane strap (priced per foot, by width) ─────────────────────────────
  {
    id: "biothane-strap",
    name: "BioThane coated webbing",
    category: "biothane",
    unit: "foot",
    source: "buckleguy.com",
    supplier: "BuckleGuy",
    exampleUrl: "https://www.buckleguy.com/biothane/",
    notes:
      "Waterproof, odor-proof coated webbing. Priced per linear foot; the " +
      "width variant follows the product (19 mm collars/straps, 25 mm the " +
      "default 1\" strap).",
    variants: [
      {
        id: "19mm",
        label: '19 mm / ¾"',
        exampleCostCents: 90,
      },
      {
        id: "25mm",
        label: '25 mm / 1"',
        exampleCostCents: 110,
      },
    ],
  },

  // ── Fasteners: Chicago screws, per SIDE ────────────────────────────────────
  // A Chicago screw is TWO pieces — a male post and a female cap that thread
  // together through the strap. The user wants each side catalogued separately
  // (you can lose or reorder one side independently). A "fully assembled"
  // Chicago screw a BOM references as `chicago-screw` costs post + cap; the
  // two sides are also individually addressable for spares/replenishment.
  {
    id: "chicago-screw-post",
    name: "Chicago screw — male post (barrel) side",
    category: "fastener",
    unit: "each",
    source: "amazon.com — listing B0FMKHYHX8 (split as spares)",
    supplier: "Amazon",
    exampleUrl: "https://www.amazon.com/dp/B0FMKHYHX8",
    exampleCostCents: 6,
    notes: "The threaded barrel half. Half of an assembled `chicago-screw`.",
  },
  {
    id: "chicago-screw-cap",
    name: "Chicago screw — female cap side",
    category: "fastener",
    unit: "each",
    source: "amazon.com — listing B0FMKHYHX8 (split as spares)",
    supplier: "Amazon",
    exampleUrl: "https://www.amazon.com/dp/B0FMKHYHX8",
    exampleCostCents: 6,
    notes: "The screw-head cap half. Half of an assembled `chicago-screw`.",
  },

  // ── Fasteners: belt-system M5 hardware ─────────────────────────────────────
  {
    id: "m5x10-button-head-cap-screw",
    name: "M5×10 button-head cap screw",
    category: "fastener",
    unit: "each",
    source: "amazon.com — listing B08DS7XJN8",
    supplier: "Amazon",
    exampleUrl: "https://www.amazon.com/dp/B08DS7XJN8",
    exampleCostCents: 8,
    notes: "Mounts most belt-system modules onto belt clips (the Kanix grid).",
  },
  {
    id: "m5-heat-set-insert",
    name: "M5 brass heat-set insert",
    category: "fastener",
    unit: "each",
    source: "amazon.com (heat-set insert assortment)",
    supplier: "Amazon",
    exampleCostCents: 5,
    notes:
      "Pressed into printed plates so M5 screws thread into brass, not plastic. " +
      "One per screw hole that must be re-openable.",
  },

  // ── Carabiners & rings (leash/collar hardware) ─────────────────────────────
  {
    id: "swivel-carabiner-1305tn-d",
    name: "Swivel carabiner 1305TN-D (black, Kanix-engraved)",
    category: "hardware",
    unit: "each",
    source: "alibaba.com — product 1600450676860",
    supplier: "Alibaba",
    exampleUrl:
      "https://www.alibaba.com/product-detail/Swivel-carabiner-1305TN-D-in-black_1600450676860.html",
    exampleCostCents: 320,
    notes:
      "7075 aluminium, 4 kN, 360° auto-locking swivel. Engraved with the Kanix " +
      "wordmark (same engrave `packaging/carabiner/` produces). Terminates every " +
      "leash and heel lead.",
  },
  {
    id: "double-ring",
    name: 'Double ring (two joined 1" rings)',
    category: "hardware",
    unit: "each",
    source: "buckleguy.com",
    supplier: "BuckleGuy",
    exampleUrl: "https://www.buckleguy.com/",
    exampleCostCents: 140,
    notes:
      "Two rings joined into a hook point — clip a carabiner through to form a " +
      "loop (cross-body leash) or hang a martingale control loop.",
  },

  // ── Buckles ────────────────────────────────────────────────────────────────
  {
    id: "cobra-buckle",
    name: "Cobra quick-release buckle (male + female pair)",
    category: "buckle",
    unit: "each",
    source: "buckleguy.com",
    supplier: "BuckleGuy",
    exampleUrl: "https://www.buckleguy.com/",
    exampleCostCents: 900,
    notes:
      "One purchased buckle = the male + female pair. On the quick-detach heel " +
      "lead the pair is SPLIT across two parts (male on the leash, female on the " +
      "belt loop) but is still ONE part in a BOM — count it once.",
  },
  {
    id: "quick-release-buckle",
    name: "Quick-release buckle",
    category: "buckle",
    unit: "each",
    source: "buckleguy.com",
    supplier: "BuckleGuy",
    exampleUrl: "https://www.buckleguy.com/",
    // Finish is a customer-selectable option; each finish is a discrete SKU.
    variants: [
      { id: "zinc-black", label: "Zinc, black", exampleCostCents: 250 },
      { id: "zinc-silver", label: "Zinc, silver", exampleCostCents: 250 },
      { id: "cobra-black", label: "Official Cobra, black", exampleCostCents: 700 },
      { id: "aluminum-black", label: "Aluminum, black", exampleCostCents: 550 },
    ],
    notes: "Collars & straps ship with a quick-release buckle. Finish is selectable.",
  },
  {
    id: "martingale-control-hardware",
    name: "Martingale control loop hardware",
    category: "hardware",
    unit: "each",
    source: "buckleguy.com",
    supplier: "BuckleGuy",
    exampleUrl: "https://www.buckleguy.com/",
    exampleCostCents: 180,
    notes: "The limited-slip control-loop hardware on a martingale collar.",
  },

  // ── Electronics ────────────────────────────────────────────────────────────
  {
    id: "nfc-tag",
    name: "NFC tag (NTAG213, waterproof disc)",
    category: "electronic",
    unit: "each",
    source: "amazon.com (NTAG213 waterproof tag)",
    supplier: "Amazon",
    exampleUrl: "https://www.amazon.com/",
    exampleCostCents: 45,
    notes:
      "Embedded ID/contact tag. Tap-to-open the dog's profile. Priced per tag; " +
      "one per unit that carries a tag.",
  },

  // ── Rivets ─────────────────────────────────────────────────────────────────
  {
    id: "rapid-rivet-post",
    name: "Rapid rivet — post half",
    category: "fastener",
    unit: "each",
    source: "buckleguy.com (split as spares)",
    supplier: "BuckleGuy",
    exampleCostCents: 5,
    notes: "The male post half of an assembled `rapid-rivet`.",
  },
  {
    id: "rapid-rivet-cap",
    name: "Rapid rivet — cap half",
    category: "fastener",
    unit: "each",
    source: "buckleguy.com (split as spares)",
    supplier: "BuckleGuy",
    exampleCostCents: 5,
    notes: "The female cap half of an assembled `rapid-rivet`.",
  },

  // ── 3D-print filament (belt-system printed plates & modules) ───────────────
  {
    id: "petg-filament",
    name: "PETG filament",
    category: "filament",
    unit: "gram",
    source: "amazon.com (1 kg PETG spool)",
    supplier: "Amazon",
    exampleUrl: "https://www.amazon.com/",
    exampleCostCents: 3,
    notes:
      "Deposited-material cost for printed belt-system parts, priced per gram. " +
      "A part's BOM quantity is its slicer-reported filament grams.",
  },
];

/** Look up a part by id. */
export function getPart(id) {
  return parts.find((p) => p.id === id);
}

/**
 * The EXAMPLE unit cost (cents) for a part id, honoring an optional variant.
 * This is the public, safe number — the cost-analysis generator overrides it
 * with the private real cost when the private package is present.
 */
export function exampleUnitCostCents(id, variant) {
  const part = getPart(id);
  if (!part) throw new Error(`Unknown part id: ${id}`);
  if (variant) {
    const v = part.variants?.find((x) => x.id === variant);
    if (!v) throw new Error(`Unknown variant "${variant}" for part "${id}"`);
    return v.exampleCostCents;
  }
  if (part.exampleCostCents == null) {
    throw new Error(
      `Part "${id}" is variant-priced — a BOM line must name a variant.`,
    );
  }
  return part.exampleCostCents;
}
