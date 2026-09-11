/**
 * Common parts file — the physical dimensions of the hardware and the fixed
 * strap allowances Kanix builds with. This is the shared source of truth for
 * lengths (carabiner length, handle-loop length, fold allowances, …) the way
 * [scad/lib/common.scad](../../../../scad/lib/common.scad) is for the SCAD
 * models.
 *
 * The parametric strap model ([model.ts](./model.ts)) reads these so the
 * computed cut lengths and fold allowances reflect real parts rather than
 * hand-tuned guesses. Change a part's length here and every strap's geometry
 * regenerates to match — that's the whole point of keeping it in one file.
 *
 * Lengths are millimetres. Values marked TBD are first estimates to be refined
 * once the parts are measured; they're named so they're trivially tunable.
 */

/** mm per inch (kept local to avoid a model↔parts import cycle). */
const INCH_MM = 25.4;

/**
 * Common parts and their build-relevant lengths, in mm. `consumesStrap` is the
 * length of BioThane a single use of the part eats up as fold-back / wrap
 * material on top of the hole-pattern jig (i.e. extra cut length).
 */
export const parts = {
  /**
   * Swivel carabiner 1305TN-D (black, Kanix-engraved) — 7075 aluminium,
   * 4 kN, 360° auto-locking swivel, ~50 g, packs in a 9 cm box. The product
   * page lists no body dimensions, so these are *estimates* from the photos +
   * packaging: a ~85 mm carabiner with the swivel bar the strap wraps sitting
   * near the spine. The strap folds around the swivel bar and the two jig
   * squares' holes align over each other (auto-locking sandwich), so a single
   * Chicago screw passes through both layers.
   *   - `totalLengthMm`: the carabiner's own reach past the fold (adds to the
   *     finished tip-to-tip length).
   *   - `barReachMm`: how far the swivel bar/attachment point sits past the
   *     fold line — what the doubled webbing actually clears.
   */
  swivelCarabiner: {
    id: "swivel-carabiner-1305tn-d",
    /** Overall part length, mm (estimate — page gives no body dims). */
    totalLengthMm: 85,
    /** Reach of the swivel attachment point past the strap fold, mm (estimate). */
    barReachMm: 25,
    /**
     * Diameter of the swivel bar the strap wraps, mm (estimate). The strap
     * folds around it as an arc of radius `barDiameterMm/2` — drives the
     * curvature in the bend-path / assembled view.
     */
    barDiameterMm: 8,
  },
  /**
   * 1" O-ring. Threaded (floating) — eats a little strap as it sits, but no
   * holes. `innerDiameterMm` is the nominal 1".
   */
  oring: {
    id: "double-ring",
    innerDiameterMm: 1 * INCH_MM,
    wrapLengthMm: 0,
  },
  /** Cobra-buckle quick-release. Strap wraps the buckle bar at the belt end. */
  cobraBuckle: {
    id: "cobra-buckle",
    totalLengthMm: 1.5 * INCH_MM,
    wrapLengthMm: 0.75 * INCH_MM,
  },
  /** Quick-release buckle (collars/straps). */
  quickReleaseBuckle: {
    id: "quick-release-buckle",
    totalLengthMm: 1.25 * INCH_MM,
    wrapLengthMm: 0.75 * INCH_MM,
  },
  /** Double ring (martingale control / hook point). */
  doubleRing: {
    id: "double-ring",
    innerDiameterMm: 1 * INCH_MM,
    wrapLengthMm: 0.5 * INCH_MM,
  },
} as const;

/**
 * Named handle / grip-loop lengths (inches): the distance from the near end at
 * which the loop's far square is punched. These set the *finished* loop size.
 * Keep them here so a "standard grip loop" is one tunable number, not repeated
 * per product.
 */
export const loopLengthsIn = {
  /** Full grip-handle loop (standard / cross-body leashes). */
  handle: 12,
  /** Short close-control loop (traffic handle). */
  shortHandle: 6,
  /** Adjustment fold-through at a buckle (collars/straps). */
  buckleAdjust: 2,
  /**
   * Belt-wrap fold on the quick-detach heel lead's 9" belt loop — the strap
   * folds back on itself around the belt. Matches the outer adjustment pair at
   * 4.5" from the top end in `scad/leash_jig_belt_loop_9in.scad`.
   */
  beltLoop: 4.5,
} as const;

export type LoopLengthName = keyof typeof loopLengthsIn;
