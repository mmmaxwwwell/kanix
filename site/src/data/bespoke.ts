/**
 * BioThane product detail — the five non-printed product lines (Leashes, Heel
 * Leads, Flat Collars, Martingale Collars, E-Collar Straps).
 *
 * This file is the typed single source of truth for the `/gear/<slug>/` detail
 * pages. It is **generated from
 * [collars-leashes.md](../../../collars-leashes.md)** at the repo root — edit
 * the markdown, then regenerate this file. The line spine is
 * [lines.ts](./lines.ts) (from `lines.md`).
 *
 * These are **physical goods Kanix makes and sells** — not downloadable,
 * open-source STLs. Do not apply the CC-BY-NC-ND / "print it yourself" framing.
 *
 * Each product just carries the qualities it has — there is no family or
 * classification field:
 * - `madeToMeasure: true` — built from the customer's measurements (collars,
 *   straps). `false` means it ships at a stock size (leashes, heel leads).
 * - `length` — the fixed length, where the product *is* a length (the leashes
 *   line is four separate products: a Traffic Handle plus 2/4/6 ft).
 *
 * No prices are hard-coded here. Material cost is computed by the cost-analysis
 * generator (`parts/cost-analysis/`) that consumes the shared parts catalog
 * (`parts/parts-catalog/`) — never hand-maintained in the site. The part `id`s
 * in `bespokeParts` below match that catalog's part ids.
 */

/**
 * A part Kanix sources to build a bespoke unit. The unit cost lives in the
 * shared parts catalog (`parts/parts-catalog/`), not here — the site only
 * references the part by `id` and describes it. Mirrors the parts table in
 * `collars-leashes.md`.
 */
export interface BespokePart {
  /** Stable id, e.g. `swivel-carabiner-1305tn-d`. Keys into the node package. */
  id: string;
  /** Human label shown in the spec list. */
  label: string;
  /** Where Kanix sources it, e.g. "buckleguy.com". */
  source: string;
  /** Optional reference URL for the part. */
  url?: string;
}

/** One line item in a product's bill of materials. */
export interface BomEntry {
  /** Part id — references a {@link BespokePart} in {@link bespokeParts}. */
  partId: string;
  /**
   * How much of the part a built unit consumes. A string because it is often
   * driven by measurements (e.g. "length × width") rather than a fixed count,
   * and some quantities are still TBD. The exact numbers are computed by the
   * future cost-analysis generator, not stored here.
   */
  quantity: string;
}

/** A configurable option presented in the (future) configurator. */
export interface BespokeOption {
  /** Option label, e.g. "BioThane color" or "Neck size". */
  label: string;
  /** Optional clarifying note, e.g. "2 ft / 4 ft / 6 ft". */
  note?: string;
}

/** One BioThane product. */
export interface BespokeProduct {
  /** URL slug — drives `/gear/<slug>/`. */
  slug: string;
  /** Slug of the line this product belongs to (keys into `lines.ts`). */
  lineSlug: string;
  /** Display name, e.g. "BioThane Leash". */
  name: string;
  /** Short one-liner shown on cards and the product header. */
  tagline: string;
  /** Longer paragraph shown on the product page. */
  description: string;
  /**
   * Whether this product is built from the customer's measurements. `true` for
   * collars and straps; `false` for leashes and heel leads, which ship at a
   * fixed size.
   */
  madeToMeasure: boolean;
  /**
   * The product's fixed length, where length *is* the product (the leashes
   * line: Traffic Handle plus 2/4/6 ft). Absent for products where length is
   * cut to order (heel leads) or not applicable (collars, straps).
   */
  length?: string;
  /** Configurable options surfaced in the (future) configurator. */
  options: BespokeOption[];
  /** Bill of materials — which parts a built unit consumes. */
  bom: BomEntry[];
}

/**
 * The parts catalog shared across the BioThane lines. Unit costs are
 * intentionally absent — they live in the future per-line node packages and
 * feed the cost-analysis generator. Generated from the parts table in
 * `collars-leashes.md`.
 */
export const bespokeParts: BespokePart[] = [
  {
    id: 'biothane-strap',
    label: 'BioThane strap',
    source: 'buckleguy.com',
    url: 'https://www.buckleguy.com',
  },
  {
    id: 'swivel-carabiner-1305tn-d',
    label: 'Swivel carabiner 1305TN-D (black, Kanix-engraved)',
    source: 'alibaba.com',
    url: 'https://www.alibaba.com/product-detail/Swivel-carabiner-1305TN-D-in-black_1600450676860.html',
  },
  {
    id: 'double-ring',
    label: 'Double ring (hook point — clip the carabiner through to form a loop)',
    source: 'buckleguy.com',
  },
  {
    id: 'chicago-screw',
    label: 'Chicago screw',
    source: 'amazon.com',
    url: 'https://www.amazon.com/dp/B0FMKHYHX8',
  },
  {
    id: 'quick-release-buckle',
    label: 'Quick-release buckle',
    source: 'buckleguy.com',
  },
  {
    id: 'cobra-buckle',
    label: 'Cobra buckle (quick-release)',
    source: 'buckleguy.com',
  },
  {
    id: 'martingale-control-hardware',
    label: 'Martingale control hardware',
    source: 'buckleguy.com',
  },
];

/**
 * The shared spec every BioThane line carries, as structured data (not prose
 * duplicated per product). `applies` keys a clause to where it's relevant so
 * pages can show only the clauses that fit a given product.
 */
export const bespokeSharedSpec: Array<{
  /** Short spec label. */
  label: string;
  /** Spec detail. */
  detail: string;
  /** Which products this clause applies to. */
  applies: 'all' | 'collars-and-straps' | 'leashes-and-heel-leads';
}> = [
  {
    label: 'Material',
    detail: 'BioThane, sourced from buckleguy.com. Waterproof and odor-proof; wipes clean.',
    applies: 'all',
  },
  {
    label: 'Fit',
    detail: 'Ships with a quick-release buckle and is adjustable a couple inches tighter than the nominal neck size.',
    applies: 'collars-and-straps',
  },
  {
    label: 'Carabiner',
    detail: 'Terminates in a swivel carabiner (1305TN-D, black) engraved with the Kanix wordmark.',
    applies: 'leashes-and-heel-leads',
  },
  {
    label: 'Assembly',
    detail: 'Assembled with eight Chicago screws.',
    applies: 'leashes-and-heel-leads',
  },
];

/**
 * The five BioThane products, in line-spine order. Generated from
 * `collars-leashes.md`.
 */
export const bespokeProducts: BespokeProduct[] = [
  {
    slug: 'traffic-handle',
    lineSlug: 'leashes',
    name: 'Traffic Handle',
    tagline: 'A short close-control handle for keeping your dog tight at your side.',
    description:
      'A roughly one-foot BioThane handle for close control: crossing a busy street, threading a crowd, or working a reactive dog in tight quarters. Grab it and your dog is right at your hip with no slack to manage. Swivel carabiner engraved with the Kanix wordmark, eight Chicago screws. Waterproof and odor-proof; wipes clean.',
    madeToMeasure: false,
    length: '~1 ft',
    options: [{ label: 'BioThane color' }],
    bom: [
      { partId: 'biothane-strap', quantity: 'length × width' },
      { partId: 'swivel-carabiner-1305tn-d', quantity: '1' },
      { partId: 'chicago-screw', quantity: '8' },
    ],
  },
  {
    slug: 'standard-leash',
    lineSlug: 'leashes',
    name: 'Standard Leash',
    tagline: 'The everyday BioThane leash: pick your length — 2, 4, or 6 feet.',
    description:
      "The everyday BioThane leash, made in the length you pick. Two feet for tight, controlled heel work and urban sidewalks; four feet for relaxed walking with room to reel in fast; six feet for loose-lead walking, recalls, and giving a dog room to range while you stay connected. Finished with a Kanix-engraved swivel carabiner and eight Chicago screws. Waterproof and odor-proof; it doesn't soak up water, mud, or saliva, and wipes clean.",
    madeToMeasure: false,
    options: [
      { label: 'Length', note: '2 ft / 4 ft / 6 ft' },
      { label: 'BioThane color' },
    ],
    bom: [
      { partId: 'biothane-strap', quantity: 'length × width' },
      { partId: 'swivel-carabiner-1305tn-d', quantity: '1' },
      { partId: 'chicago-screw', quantity: '8' },
    ],
  },
  {
    slug: 'cross-body-leash',
    lineSlug: 'leashes',
    name: 'Hands-Free Cross-Body Leash',
    tagline: 'Wear it across your body, hands-free: pick your length — 6, 8, or 10 feet.',
    description:
      "A long BioThane leash built to wear hands-free. A Kanix-engraved swivel carabiner at each end and two double-ring hook points along the strap let you clip back to form a loop: across your body, around your waist, or run two dogs from one lead. Clip both ends to a single dog for an adjustable-length walking leash, or open it up to its full length for recalls and range. Waterproof and odor-proof; it doesn't soak up water, mud, or saliva, and wipes clean.",
    madeToMeasure: false,
    options: [
      { label: 'Length', note: '6 ft / 8 ft / 10 ft' },
      { label: 'BioThane color' },
    ],
    bom: [
      { partId: 'biothane-strap', quantity: 'length × width' },
      { partId: 'swivel-carabiner-1305tn-d', quantity: '2' },
      { partId: 'double-ring', quantity: '2' },
      { partId: 'chicago-screw', quantity: '8' },
    ],
  },
  {
    slug: 'quick-detach-biothane-heel-lead',
    lineSlug: 'leashes',
    name: 'Quick-Detach BioThane Heel Lead',
    tagline: 'Hands-free, belt-mounted heel lead: both hands free for training and gear.',
    description:
      "A hands-free belt-mounted heel lead in two parts joined by a cobra quick-release connector: a 2 ft leash with a dual-action swivel carabiner (Kanix-engraved) at the collar and the cobra male at its other end, and a 9\" belt loop that wraps the belt and carries the cobra female. Snap the cobra to mount, pop it to detach — the belt loop stays on the belt. BioThane construction wipes clean. The belt loop is also surfaced as a belt module in the Belt System.",
    madeToMeasure: false,
    options: [
      { label: 'BioThane color' },
      { label: 'Heel length' },
    ],
    // Two parts joined by one cobra connector (male on the leash, female on the
    // belt loop). Leash: carabiner fold (4 screws) + cobra-male fold (4) = 8.
    // Belt loop: belt-wrap fold (4) + cobra-female capture (2) = 6. Total 14.
    bom: [
      { partId: 'biothane-strap', quantity: 'leash 24" + belt loop 9", × width' },
      { partId: 'swivel-carabiner-1305tn-d', quantity: '1' },
      { partId: 'chicago-screw', quantity: '14' },
      { partId: 'cobra-buckle', quantity: '1 (male on leash, female on belt loop)' },
    ],
  },
  {
    slug: 'flat-collar',
    lineSlug: 'collars',
    name: 'Bespoke Flat Collar',
    tagline: "A clean BioThane flat collar, made to your dog's measurements.",
    description:
      "A flat collar cut from BioThane and built to your dog's neck size. Quick-release buckle for fast on-and-off, with a couple inches of tighten room built in so the fit stays right as your dog's coat or weight changes. Waterproof, odor-proof, wipes clean.",
    madeToMeasure: true,
    options: [
      { label: 'BioThane color' },
      { label: 'BioThane width', note: '19 mm / ¾ in or 25 mm / 1 in' },
      { label: 'Neck circumference' },
      { label: 'Buckle', note: 'zinc black / zinc silver / black Cobra / black aluminum' },
    ],
    bom: [
      { partId: 'biothane-strap', quantity: 'neck circumference + adjustment × width' },
      { partId: 'quick-release-buckle', quantity: '1' },
      { partId: 'chicago-screw', quantity: 'TBD' },
    ],
  },
  {
    slug: 'martingale-collar',
    lineSlug: 'collars',
    name: 'Bespoke Martingale Collar',
    tagline: 'Limited-slip control without the choke, built in BioThane.',
    description:
      'A BioThane martingale collar whose limited-slip control loop tightens just enough to prevent back-out without choking. Quick-release buckle and a couple inches of tighten room, sized to your dog. The same waterproof, wipe-clean BioThane as the rest of the line.',
    madeToMeasure: true,
    options: [
      { label: 'BioThane color' },
      { label: 'BioThane width', note: '19 mm / ¾ in or 25 mm / 1 in' },
      { label: 'Neck circumference' },
      { label: 'Buckle', note: 'zinc black / zinc silver / black Cobra / black aluminum' },
    ],
    bom: [
      { partId: 'biothane-strap', quantity: 'neck circumference + control loop + adjustment × width' },
      { partId: 'quick-release-buckle', quantity: '1' },
      { partId: 'martingale-control-hardware', quantity: '1' },
      { partId: 'chicago-screw', quantity: 'TBD' },
    ],
  },
  {
    slug: 'ecollar-strap',
    lineSlug: 'collars',
    name: 'Bespoke E-Collar Strap',
    tagline: 'A BioThane replacement strap sized to your receiver and your dog.',
    description:
      "A BioThane strap for your e-collar receiver: a tougher, wipe-clean alternative to the rubber strap your unit shipped with. Quick-release buckle and a couple inches of tighten room, sized to your dog's neck. (Bring your own receiver; this is the strap, not the unit.)",
    madeToMeasure: true,
    options: [
      { label: 'BioThane color' },
      { label: 'BioThane width', note: '19 mm / ¾ in or 25 mm / 1 in' },
      { label: 'Neck circumference' },
      { label: 'Receiver model', note: 'hole spacing' },
      { label: 'Buckle', note: 'zinc black / zinc silver / black Cobra / black aluminum' },
    ],
    bom: [
      { partId: 'biothane-strap', quantity: 'neck circumference + adjustment × width' },
      { partId: 'quick-release-buckle', quantity: '1' },
      { partId: 'chicago-screw', quantity: 'TBD, by receiver' },
    ],
  },
];

/** Lookup a part by id. */
export function getBespokePart(id: string): BespokePart | undefined {
  return bespokeParts.find((p) => p.id === id);
}

/** Lookup a product by slug. */
export function getBespokeProduct(slug: string): BespokeProduct | undefined {
  return bespokeProducts.find((p) => p.slug === slug);
}

/** All BioThane products belonging to a given line slug, in catalog order. */
export function bespokeProductsForLine(lineSlug: string): BespokeProduct[] {
  return bespokeProducts.filter((p) => p.lineSlug === lineSlug);
}
