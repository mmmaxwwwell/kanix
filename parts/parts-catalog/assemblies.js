// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// assemblies.js — the INTERIOR nodes of the Kanix parts tree.
//
// An assembly is something Kanix BUILDS rather than buys. It carries no price
// of its own: its cost is Σ(component quantity × component cost), resolved
// recursively down to the priced leaves in `parts.js`. Nothing in this file
// ever hard-codes a cost — that is the whole point of the tree.
//
// ── Why a tree and not a flat BOM ────────────────────────────────────────────
// A flat "product → list of parts" model forces two lies:
//
//   1. Composite hardware has to be priced twice. An assembled Chicago screw
//      is a post plus a cap; a flat catalog lists all three and hand-sums the
//      third, so the sum silently rots the moment a half's price changes.
//   2. Shared hardware has to be faked. The quick-detach heel lead is two
//      physical pieces that split ONE purchased cobra buckle between them; a
//      flat model has to zero the buckle out on one piece to avoid counting it
//      twice, which makes that piece's standalone cost wrong.
//
// The tree fixes both: `chicago-screw` is an assembly of its two halves, and
// the cobra buckle hangs off the heel-lead PRODUCT node — above the two pieces
// that share it — so it is counted exactly once and neither piece lies.
//
// ── Levels ───────────────────────────────────────────────────────────────────
//   product     A sellable unit. The root of a costable tree.
//   variant     A costable flavour of a product (a length, a neck size).
//   subassembly A physical piece of a product (the heel lead's leash half).
//   hardware    A purchased item that is itself built from halves.
//
// A component references any other node by `ref` — leaf or assembly — so the
// tree nests arbitrarily deep and a node can be reused by many parents.

/**
 * @typedef {Object} Component
 * @property {string}  ref        Node id: a leaf in parts.js or an assembly here.
 * @property {number}  qty        Quantity of `ref`, in that node's unit.
 * @property {string} [variant]   Priced variant id (only meaningful for leaves).
 * @property {string} [note]      Public-safe note: why this quantity.
 */

/**
 * @typedef {Object} Assembly
 * @property {string}  id          Stable slug. Never rename — it is the join key.
 * @property {string}  name        Human name.
 * @property {"product"|"variant"|"subassembly"|"hardware"} level
 * @property {Component[]} components  What this node is built from.
 * @property {string} [product]    Product slug (products/variants only) — keys
 *                                 into bespoke.ts / attachments.ts.
 * @property {string} [line]       Product-line slug (lines.ts).
 * @property {string} [notes]      Public-safe notes.
 */

// Finished cut length in feet. Mirrors the parametric strap model's
// `cutLengthMm` (site/src/lib/strap/model.ts) ÷ 304.8; transcribed as data so
// this package stays dependency-free. When the model's numbers change, change
// them here too.
const ft = (feet) => feet;

/** @type {Assembly[]} */
export const assemblies = [
  // ── Hardware built from halves ─────────────────────────────────────────────
  // These exist so a BOM can say "8 Chicago screws" without anyone ever
  // hand-summing a post and a cap. Cost rolls up; it is never transcribed.
  {
    id: "chicago-screw",
    name: "Chicago screw (assembled)",
    level: "hardware",
    components: [
      { ref: "chicago-screw-post", qty: 1 },
      { ref: "chicago-screw-cap", qty: 1 },
    ],
    notes:
      "One assembled screw = one post + one cap threaded through the strap. " +
      "The two halves stay individually addressable for spares/replenishment.",
  },
  {
    id: "rapid-rivet",
    name: "Rapid rivet (double-cap, assembled)",
    level: "hardware",
    components: [
      { ref: "rapid-rivet-post", qty: 1 },
      { ref: "rapid-rivet-cap", qty: 1 },
    ],
    notes: "One post + one cap set through the strap.",
  },

  // ── Leashes ────────────────────────────────────────────────────────────────
  {
    id: "traffic-handle-1ft",
    name: "Traffic Handle (~1 ft)",
    level: "variant",
    product: "traffic-handle",
    line: "leashes",
    components: [
      { ref: "biothane-strap", variant: "25mm", qty: ft(2.1), note: "~1 ft finished + carabiner fold + short handle loop" },
      { ref: "swivel-carabiner-1305tn-d", qty: 1 },
      { ref: "chicago-screw", qty: 8, note: "4 carabiner fold + 4 handle loop" },
    ],
  },
  ...[2, 4, 6].map((feet) => ({
    id: `standard-leash-${feet}ft`,
    name: `Standard Leash ${feet} ft`,
    level: "variant",
    product: "standard-leash",
    line: "leashes",
    components: [
      { ref: "biothane-strap", variant: "25mm", qty: ft(feet + 1.1), note: "finished length + carabiner fold + handle loop folds" },
      { ref: "swivel-carabiner-1305tn-d", qty: 1 },
      { ref: "chicago-screw", qty: 8, note: "4 carabiner fold + 4 handle loop" },
    ],
  })),
  ...[6, 8, 10].map((feet) => ({
    id: `cross-body-leash-${feet}ft`,
    name: `Hands-Free Cross-Body Leash ${feet} ft`,
    level: "variant",
    product: "cross-body-leash",
    line: "leashes",
    components: [
      { ref: "biothane-strap", variant: "25mm", qty: ft(feet + 1.4), note: "finished length + two carabiner folds" },
      { ref: "swivel-carabiner-1305tn-d", qty: 2, note: "one at each end" },
      { ref: "double-ring", qty: 2, note: "two hook points along the strap" },
      { ref: "chicago-screw", qty: 8, note: "4 per end carabiner fold" },
    ],
  })),

  // ── Heel Leads — the case the flat model could not express ─────────────────
  // Two physical pieces joined by ONE purchased cobra buckle. Each piece is a
  // subassembly costed WITHOUT the buckle, so each is truthful on its own; the
  // buckle hangs off the product node above them, where it is counted once.
  {
    id: "heel-lead-leash-2ft",
    name: 'Heel Lead — 2 ft leash piece (carabiner + cobra male)',
    level: "subassembly",
    product: "quick-detach-biothane-heel-lead",
    line: "heel-leads",
    components: [
      { ref: "biothane-strap", variant: "25mm", qty: ft(2.6), note: '24" finished + carabiner fold + cobra-male fold' },
      { ref: "swivel-carabiner-1305tn-d", qty: 1, note: "dog end" },
      { ref: "chicago-screw", qty: 8, note: "4 carabiner fold + 4 cobra-male fold" },
    ],
    notes: "Excludes the cobra buckle — that is shared, and hangs off the product node.",
  },
  {
    id: "heel-lead-belt-loop-9in",
    name: 'Heel Lead — 9" belt loop piece (cobra female)',
    level: "subassembly",
    product: "quick-detach-biothane-heel-lead",
    line: "heel-leads",
    components: [
      { ref: "biothane-strap", variant: "25mm", qty: ft(1.0), note: '9" finished + belt-wrap fold' },
      { ref: "chicago-screw", qty: 6, note: "4 belt-wrap fold + 2 capture the cobra female" },
    ],
    notes:
      "The piece that loops onto the belt — this is what the belt editor treats " +
      "as a module. Excludes the shared cobra buckle.",
  },
  {
    id: "quick-detach-biothane-heel-lead",
    name: "Quick-Detach BioThane Heel Lead (complete)",
    level: "product",
    product: "quick-detach-biothane-heel-lead",
    line: "heel-leads",
    components: [
      { ref: "heel-lead-leash-2ft", qty: 1 },
      { ref: "heel-lead-belt-loop-9in", qty: 1 },
      { ref: "cobra-buckle", qty: 1, note: "ONE purchased buckle, split male/female across the two pieces" },
    ],
  },

  // ── Flat Collars (made to measure — example 16" neck) ──────────────────────
  {
    id: "flat-collar-16in",
    name: 'Bespoke Flat Collar (example 16" neck)',
    level: "variant",
    product: "flat-collar",
    line: "flat-collars",
    components: [
      { ref: "biothane-strap", variant: "19mm", qty: ft(1.7), note: 'neck circ + buckle wrap + adjustment fold (example 16")' },
      { ref: "quick-release-buckle", variant: "zinc-black", qty: 1, note: "finish selectable — costed at zinc black" },
      { ref: "chicago-screw", qty: 4, note: "buckle square + adjustment fold" },
    ],
  },

  // ── Martingale Collars (made to measure — example 16" neck) ────────────────
  {
    id: "martingale-collar-16in",
    name: 'Bespoke Martingale Collar (example 16" neck)',
    level: "variant",
    product: "martingale-collar",
    line: "martingale-collars",
    components: [
      { ref: "biothane-strap", variant: "19mm", qty: ft(2.0), note: 'neck circ + control loop + buckle wrap + adjustment (example 16")' },
      { ref: "quick-release-buckle", variant: "zinc-black", qty: 1, note: "finish selectable — costed at zinc black" },
      { ref: "martingale-control-hardware", qty: 1 },
      { ref: "double-ring", qty: 1, note: "control-loop hook point" },
      { ref: "chicago-screw", qty: 6 },
    ],
  },

  // ── E-Collar Straps (made to measure — example 16" neck) ───────────────────
  {
    id: "ecollar-strap-16in",
    name: 'Bespoke E-Collar Strap (example 16" neck)',
    level: "variant",
    product: "ecollar-strap",
    line: "ecollar-straps",
    components: [
      { ref: "biothane-strap", variant: "19mm", qty: ft(1.7), note: 'neck circ + buckle wrap + adjustment (example 16")' },
      { ref: "quick-release-buckle", variant: "zinc-black", qty: 1, note: "finish selectable — costed at zinc black" },
      { ref: "chicago-screw", qty: 4, note: "buckle + receiver mount (varies by receiver)" },
    ],
  },

  // ── Belt System (printed / open-source) ────────────────────────────────────
  // Printed parts cost deposited filament (slicer-reported grams) plus the
  // mounting hardware. One worked example; add a node per attachment as they
  // get costed.
  {
    id: "waste-bag-holder",
    name: "Waste Bag Holder module (printed)",
    level: "product",
    product: "waste-bag-holder",
    line: "belt-system",
    components: [
      { ref: "petg-filament", qty: 42, note: "slicer-reported grams for the printed body + cap" },
      { ref: "m5x10-button-head-cap-screw", qty: 6, note: "mounts the module to a belt clip" },
      { ref: "m5-heat-set-insert", qty: 6, note: "one per screw hole in the printed plate" },
      { ref: "nfc-tag", qty: 1, note: "tap-to-open profile tag embedded in the plate" },
    ],
  },
];

/** Look up an assembly by id. */
export function getAssembly(id) {
  return assemblies.find((a) => a.id === id);
}
