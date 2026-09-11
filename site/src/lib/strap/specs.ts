/**
 * Per-product strap specs — the *authoring source* for the schematic diagrams.
 *
 * Each entry is a parametric definition (lengths + jig offsets), NOT baked
 * positions; {@link buildStrap} turns it into geometry. Keyed by the bespoke
 * product slugs in [bespoke.ts](../../data/bespoke.ts). Multi-length products
 * (Standard / Cross-Body leash) declare a list of length variants; made-to-
 * measure collars/straps use a single representative size for the preview
 * (the diagram is labelled "example size" by the renderer).
 *
 * The generator (`scripts/gen-straps.mjs`) expands these into one
 * `*.strap.json` per product/variant under `src/data/straps/`.
 */

import { buildStrap, type StrapRender, type StrapSpec } from "./model.ts";
import { loopLengthsIn } from "./parts.ts";

/**
 * A product's full set of strap variants. Single-variant products have one
 * entry; multi-length products have one per length.
 */
export interface ProductStrapSpecs {
  /** Product slug (keys into bespoke.ts). */
  slug: string;
  /** True for made-to-measure products — diagram notes "example size". */
  exampleSize?: boolean;
  /** One spec per renderable variant. */
  variants: StrapSpec[];
}

/** Build the leash variants for a product with a handle loop + carabiner end. */
function leashVariants(slug: string, lengthsFt: number[]): StrapSpec[] {
  return lengthsFt.map((ft) => ({
    slug,
    kind: "leash" as const,
    finishedLengthIn: ft * 12,
    variant: `${ft}ft`,
    endLoop: { inset: "carabiner" as const },
    handleLoop: { offsetIn: loopLengthsIn.handle },
  }));
}

/**
 * The strap specs for every BioThane product that has a geometry today. Collars
 * use a representative ~16" neck for the example diagram; the real made-to-
 * measure geometry is a later increment (needs the customer's neck size, and
 * for the e-collar strap the receiver hole spacing).
 */
export const productStrapSpecs: ProductStrapSpecs[] = [
  {
    slug: "traffic-handle",
    variants: [
      {
        slug: "traffic-handle",
        kind: "leash",
        finishedLengthIn: 12,
        variant: "1ft",
        endLoop: { inset: "carabiner" },
        handleLoop: { offsetIn: loopLengthsIn.shortHandle },
      },
    ],
  },
  {
    slug: "standard-leash",
    variants: leashVariants("standard-leash", [2, 4, 6]),
  },
  {
    slug: "cross-body-leash",
    variants: [6, 8, 10].map((ft) => ({
      slug: "cross-body-leash",
      kind: "leash" as const,
      finishedLengthIn: ft * 12,
      variant: `${ft}ft`,
      // Hands-free cross-body: a swivel-carabiner loop at BOTH ends.
      endLoop: { inset: "carabiner" as const },
      nearEndLoop: { inset: "carabiner" as const },
      // Two pairs of threaded 1" O-rings — two doubled hook points along the
      // strap (clip the carabiner through a pair to form a loop).
      orings: [0.3, 0.34, 0.66, 0.7],
    })),
  },
  {
    // The quick-detach heel lead is two physical parts joined by a cobra
    // quick-release connector (so it detaches from the belt without unthreading
    // anything). The cobra is split: the MALE half lives on the leash part, the
    // FEMALE half on the belt-loop part — together they're one purchased buckle.
    //   - "leash"     → the 2 ft leash: swivel carabiner at the dog end, cobra
    //                   male at the belt end (scad/leash_jig_2ft_cobra_end.scad).
    //   - "belt-loop" → the 9" loop that wraps the belt and carries the cobra
    //                   female (scad/leash_jig_belt_loop_9in.scad).
    slug: "quick-detach-biothane-heel-lead",
    variants: [
      {
        slug: "quick-detach-biothane-heel-lead",
        kind: "leash",
        // 2 ft, carabiner tip → cobra-male fold center. Carabiner fold at the
        // dog end (3"); cobra male held by a fold-back loop at the belt end (4"
        // inset, leash_jig_2ft_cobra_end.scad). Each fold → 4 screws (8 total).
        finishedLengthIn: 24,
        variant: "leash",
        endLoop: { inset: "carabiner" },
        buckle: { type: "cobraBuckle", half: "male", mount: "fold", insetIn: 4 },
      },
      {
        slug: "quick-detach-biothane-heel-lead",
        kind: "leash",
        // 9" belt loop: the two end squares fold 180° and stack → 4 screws (the
        // belt wrap); the cobra female is clamped between the 2.5"/4.5" pairs →
        // 2 screws (leash_jig_belt_loop_9in.scad). 6 screws total. The female
        // half adds no buckle to the BOM — the pair is counted on the leash.
        finishedLengthIn: 9,
        variant: "belt-loop",
        handleLoop: { offsetIn: loopLengthsIn.beltLoop },
        buckle: { type: "cobraBuckle", half: "female", mount: "capture", insetIn: 2 },
      },
    ],
  },
  {
    slug: "flat-collar",
    exampleSize: true,
    variants: [
      {
        slug: "flat-collar",
        kind: "collar",
        finishedLengthIn: 16,
        variant: "16in",
        buckle: { type: "quickReleaseBuckle" },
        // The adjustment end folds back through the buckle (one square).
        handleLoop: { offsetIn: loopLengthsIn.buckleAdjust },
      },
    ],
  },
  {
    slug: "martingale-collar",
    exampleSize: true,
    variants: [
      {
        slug: "martingale-collar",
        kind: "collar",
        finishedLengthIn: 16,
        variant: "16in",
        buckle: { type: "quickReleaseBuckle" },
        handleLoop: { offsetIn: loopLengthsIn.buckleAdjust },
        // The limited-slip control loop hangs off two rings.
        doubleRings: [0.5],
      },
    ],
  },
  {
    slug: "ecollar-strap",
    exampleSize: true,
    variants: [
      {
        slug: "ecollar-strap",
        kind: "collar",
        finishedLengthIn: 16,
        variant: "16in",
        buckle: { type: "quickReleaseBuckle" },
        handleLoop: { offsetIn: loopLengthsIn.buckleAdjust },
      },
    ],
  },
];

/** Look up a product's specs by slug. */
export function getProductStrapSpecs(slug: string): ProductStrapSpecs | undefined {
  return productStrapSpecs.find((p) => p.slug === slug);
}

/** Evaluate every variant of every product into renders (used by the generator). */
export function buildAllStraps(): Array<{
  slug: string;
  exampleSize: boolean;
  renders: StrapRender[];
}> {
  return productStrapSpecs.map((p) => ({
    slug: p.slug,
    exampleSize: p.exampleSize ?? false,
    renders: p.variants.map(buildStrap),
  }));
}
