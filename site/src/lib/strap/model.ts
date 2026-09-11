/**
 * Parametric strap model — the *equations* that produce a BioThane product's
 * fabrication geometry. Nothing here is a hand-authored distance: every hole
 * and hardware position is computed from a small set of constants and the
 * product's parameters (length, jig offsets), exactly like the OpenSCAD jigs.
 *
 * This is the TypeScript port of the jig geometry in
 * [scad/lib/leash-jig.scad](../../../../scad/lib/leash-jig.scad) and the
 * `scad/leash_jig_*.scad` fixtures. The constants below MUST stay in sync with
 * that file — if the strap width or Chicago-screw cap geometry changes there,
 * change it here too. A product is an *assembly of jigs* (hole-punch patterns)
 * placed at computed distances along a strap, plus inline hardware.
 *
 * The evaluator {@link buildStrap} turns a {@link StrapSpec} into a
 * {@link StrapRender} of absolute millimetre positions + derived counts. The
 * generator script (`scripts/gen-straps.mjs`) writes one `*.strap.json`
 * artifact per product/variant from this; the `StrapDiagram.astro` component
 * draws the artifact to scale. This mirrors the SCAD → `.holes.json` → editor
 * pipeline.
 */

import { parts } from "./parts.ts";
import { type BendPath, type BendSegment, type PathMarker, straight, arc } from "./bend.ts";

// ─── Constants (ported from scad/lib/leash-jig.scad) ─────────────────────────

/** BioThane strap width, mm. (`strap_width` in leash-jig.scad.) */
export const STRAP_WIDTH_MM = 24.8;
/** BioThane strap thickness, mm. (`strap_thickness`.) */
export const STRAP_THICKNESS_MM = 2.5;
/**
 * Chicago-screw hole center-to-center pitch, mm. Driven by the 10 mm cap
 * geometry, not the 6 mm hole: `cap_d + gap` where `gap = (width - 2·cap)/3`.
 * (`hole_pitch` in leash-jig.scad → 11.6.)
 */
export const HOLE_PITCH_MM = 11.6;
/** Distance from a strap edge to the nearest hole center, mm. (`edge_to_center` → 6.6.) */
export const EDGE_TO_CENTER_MM = 6.6;
/** mm per inch. (`inch` in leash-jig.scad.) */
export const INCH_MM = 25.4;

/**
 * The two end-loop variants from the SCAD fixtures: the second 4-screw square's
 * inner edge sits this many inches from the strap end.
 *   - carabiner end → 3"  (leash_jig_2ft_carabiner_end.scad)
 *   - cobra end     → 4"  (leash_jig_2ft_cobra_end.scad)
 */
export const END_LOOP_INSET_IN = { carabiner: 3, cobra: 4 } as const;
export type EndLoopInset = keyof typeof END_LOOP_INSET_IN;

/** in → mm. */
export const inches = (n: number): number => n * INCH_MM;
/** mm → in, rounded to a sensible display precision. */
export const mmToIn = (mm: number): number => mm / INCH_MM;

// ─── Output shapes ───────────────────────────────────────────────────────────

/** One Chicago-screw hole at an absolute position along the strap. */
export interface Hole {
  /** Distance from the strap origin (the near end), mm. */
  x: number;
  /** Lateral offset from the strap centerline, mm (±HOLE_PITCH_MM/2). */
  y: number;
  /** Which placed feature produced this hole (for labelling/grouping). */
  feature: string;
}

/** A hardware item drawn on the diagram. May or may not consume screws/holes. */
export interface HardwareItem {
  type:
    | "swivelCarabiner"
    | "oring"
    | "cobraBuckle"
    | "quickReleaseBuckle"
    | "doubleRing"
    | "loopFold";
  /** Center position along the strap, mm from the near end. */
  x: number;
  /** Human label for the diagram. */
  label: string;
}

/** The evaluated, drawable geometry for one strap unit. */
export interface StrapRender {
  /** Source product slug. */
  slug: string;
  /** Variant tag for multi-length / made-to-measure products (e.g. "4ft", "16in"). */
  variant: string;
  /** Strap width, mm. */
  widthMm: number;
  /**
   * Total cut length of BioThane, mm — the *flat* length before folding,
   * including any fold allowance for end loops. This is what you cut.
   */
  cutLengthMm: number;
  /**
   * The finished working length, mm — tip-to-tip of the assembled unit
   * (shorter than the cut length when an end folds back). Drives the diagram's
   * to-scale envelope.
   */
  finishedLengthMm: number;
  /**
   * The real **assembled** tip-to-tip length, mm — the axial span of the
   * folded shape (carabiner tip to the open handle-loop apex), measured on the
   * assembled bend path. This is what the customer measures on the finished
   * unit and differs from `finishedLengthMm` (a reference-to-reference figure)
   * by the carabiner reach + the open loop's forward extent.
   */
  tipToTipMm: number;
  /** Every computed Chicago-screw hole. */
  holes: Hole[];
  /** Every drawn hardware item. */
  hardware: HardwareItem[];
  /**
   * The *assembled* strap as a bend path — the flat cut length given its real
   * curve (folded around carabiner bars, bent into a grip loop). Drives the
   * assembled schematic view and the build-step illustrations. Computed from
   * the same features as `holes`/`hardware`.
   */
  assembly: BendPath;
  /** Derived counts (computed, never authored). */
  counts: {
    /** One Chicago screw per hole. */
    chicagoScrews: number;
    swivelCarabiners: number;
    orings: number;
    cobraBuckles: number;
    quickReleaseBuckles: number;
    doubleRings: number;
  };
}

// ─── Jig primitives (the equations) ──────────────────────────────────────────

/**
 * A 4-screw square: two rows `HOLE_PITCH_MM` apart, each row two holes at
 * `±HOLE_PITCH_MM/2`. `firstRowX` is the absolute X of the first (lower) row.
 * Mirrors `hole_ys = [a, a + hole_pitch]` with `x = ±hole_pitch/2` in the SCAD.
 */
export function fourScrewSquare(firstRowX: number, feature: string): Hole[] {
  const rows = [firstRowX, firstRowX + HOLE_PITCH_MM];
  const lateral = [-HOLE_PITCH_MM / 2, HOLE_PITCH_MM / 2];
  return rows.flatMap((x) => lateral.map((y) => ({ x, y, feature })));
}

/**
 * A single 2-hole row at `rowX` (two holes at `±HOLE_PITCH_MM/2`). The
 * belt-loop jig punches lone pairs (not squares) at the 2.5"/4.5" rows that
 * clamp the cobra female; two stacked pairs share 2 screws.
 */
export function twoHolePair(rowX: number, feature: string): Hole[] {
  return [-HOLE_PITCH_MM / 2, HOLE_PITCH_MM / 2].map((y) => ({ x: rowX, y, feature }));
}

/**
 * End-loop jig — the FLAT punch pattern. The strap is punched with **two 4-hole
 * squares** (the `leash_jig_2ft_{carabiner,cobra}_end.scad` pattern): an end
 * square flush with the strap end, plus a second square whose inner edge sits
 * `insetIn` inches up. The flat schematic draws **all 8 holes at their real
 * flat positions** (two squares `insetIn` apart) — that's the pattern you
 * actually drill with the jig.
 *
 * When the strap is folded around the carabiner's swivel bar at the midpoint
 * between the squares, the two squares' holes land on top of each other (the
 * auto-locking sandwich): one Chicago screw passes through both layers, so the
 * loop consumes **4 screws** for its 8 holes. The caller divides loop holes by
 * two for the screw count; the *assembled* view collapses them visually.
 *
 * `endOuterX` is the absolute X of the strap's flat end on this side; `dir` is
 * +1 for the near end (the loop runs toward +X, into the body) and −1 for the
 * far end (toward −X). Returns the two squares' flat holes plus the fold line
 * and carabiner position for the assembled view.
 */
export function endLoop(
  endOuterX: number,
  dir: 1 | -1,
  insetIn: number,
  feature: string,
): {
  /** All 8 flat-pattern holes (both squares), at the positions you drill. */
  holes: Hole[];
  /** X of the fold line (where the strap wraps the swivel bar). */
  foldX: number;
  /** X where the carabiner attaches (the finished tip of this end). */
  carabinerX: number;
  /** Flat strap length this loop consumes, mm (for cut length). */
  flatConsumedMm: number;
} {
  const inset = inches(insetIn);
  // End square: first row one EDGE_TO_CENTER in from the flat end.
  const endRow0 = endOuterX + dir * EDGE_TO_CENTER_MM;
  // Second square: inner edge `inset` from the end, first row a further
  // EDGE_TO_CENTER in.
  const secRow0 = endOuterX + dir * (inset + EDGE_TO_CENTER_MM);
  const holes = [
    ...fourScrewSquare(dir === 1 ? endRow0 : endRow0 - HOLE_PITCH_MM, feature),
    ...fourScrewSquare(dir === 1 ? secRow0 : secRow0 - HOLE_PITCH_MM, feature),
  ];
  // Fold line at the midpoint between the two squares' inner edges.
  const foldX = endOuterX + dir * (inset / 2);
  // Carabiner sits past the fold (away from the body).
  const carabinerX = endOuterX - dir * parts.swivelCarabiner.barReachMm;
  // Flat strap consumed: the full inset + both square depths.
  const flatConsumedMm = inset + 2 * (HOLE_PITCH_MM + EDGE_TO_CENTER_MM);
  return { holes, foldX, carabinerX, flatConsumedMm };
}

/**
 * Handle / belt loop: a 4-screw square placed `offsetIn` inches from a
 * reference end. Same jig as one square of the end-loop. `originX`/`dir` as in
 * {@link endLoop}; the square's *inner edge* sits at `offsetIn` from origin.
 */
export function offsetSquare(
  originX: number,
  dir: 1 | -1,
  offsetIn: number,
  feature: string,
): Hole[] {
  const base = originX + dir * (inches(offsetIn) + EDGE_TO_CENTER_MM);
  return fourScrewSquare(dir === 1 ? base : base - HOLE_PITCH_MM, feature);
}

/**
 * Grip / handle loop — the SAME two-square fold as {@link endLoop}, but folded
 * back onto the strap body (no carabiner): an end square flush with the near
 * end plus a second square `offsetIn` inches in, folded square-onto-square at
 * the midpoint so the 8 holes collapse to **4 screws**. The finished loop is a
 * teardrop the handler grips; the doubled flat run folds into the body, so the
 * cut length consumes the full flat run while the finished forward extent is
 * only a small grip past the fold.
 *
 * Mirrors `scad/leash_jig_handle_loop.scad` (end square + 12" square).
 * `originX`/`dir` as in {@link endLoop}.
 */
export function handleLoop(
  originX: number,
  dir: 1 | -1,
  offsetIn: number,
  feature: string,
): {
  /** All 8 flat-pattern holes (end square + square at offset). */
  holes: Hole[];
  foldX: number;
  /** Flat strap consumed by the loop, mm. */
  flatConsumedMm: number;
} {
  const inset = inches(offsetIn);
  const endRow0 = originX + dir * EDGE_TO_CENTER_MM;
  const secRow0 = originX + dir * (inset + EDGE_TO_CENTER_MM);
  const holes = [
    ...fourScrewSquare(dir === 1 ? endRow0 : endRow0 - HOLE_PITCH_MM, feature),
    ...fourScrewSquare(dir === 1 ? secRow0 : secRow0 - HOLE_PITCH_MM, feature),
  ];
  const foldX = originX + dir * (inset / 2);
  const flatConsumedMm = inset + 2 * (HOLE_PITCH_MM + EDGE_TO_CENTER_MM);
  return { holes, foldX, flatConsumedMm };
}

// ─── Spec → render evaluator ─────────────────────────────────────────────────

/**
 * A product's parametric definition. All distances are *parameters* the
 * evaluator turns into positions — no baked coordinates. Authored in
 * `specs.ts`.
 */
export interface StrapSpec {
  /** Bespoke product slug (keys into bespoke.ts). */
  slug: string;
  /** Strap form, affects how the diagram draws it. */
  kind: "leash" | "collar";
  /**
   * The product's intended measurement, inches. Its meaning depends on `kind`:
   *
   *   - **leash** → the finished working length: the distance from one end's
   *     reference point to the other's, measured along the assembled unit. The
   *     reference point is the **carabiner tip** for a carabiner end and the
   *     **jig center (fold)** for a handle loop. So a "2 ft" standard leash is
   *     exactly 2 ft from the carabiner tip to the handle-loop jig center.
   *   - **collar** → the **neck circumference**: the centerline length the
   *     strap wraps the neck (buckle reference to the adjustment-fold center).
   *     The cut length adds the buckle wrap and the adjustment fold-back.
   *
   * All feature positions are anchored so this measurement is exact.
   */
  finishedLengthIn: number;
  /** Variant tag, e.g. "4ft" or "16in". */
  variant: string;
  /** Strap width, mm (defaults to STRAP_WIDTH_MM = ~1"). */
  widthMm?: number;
  /**
   * End loop on the far end (folds the strap around a carabiner/hardware).
   * `inset` selects the second-square offset (3" carabiner / 4" cobra).
   */
  endLoop?: { inset: EndLoopInset };
  /**
   * End loop on the *near* end too (the cross-body hands-free leash has a
   * carabiner loop at both ends). Same jig, punched up from the origin.
   */
  nearEndLoop?: { inset: EndLoopInset };
  /**
   * Handle / grip loop punched `offsetIn` inches in from the near end. The
   * loop folds the strap back on itself, so it adds a fold allowance to the
   * cut length.
   */
  handleLoop?: { offsetIn: number };
  /**
   * A buckle at the near end (collars/straps & heel-lead belt end). One square
   * of screws fastens the strap around the buckle bar.
   *
   * `half` applies to the quick-detach cobra connector, which is split across
   * two physical parts: the **male** half rides on the leash (the part with the
   * swivel carabiner) and the **female** half rides on the belt loop. The two
   * halves are one purchased cobra buckle, so the BOM counts the pair on the
   * male half only (the female half sets `half: "female"` and contributes no
   * buckle to the count). Omit `half` for a normal single-piece buckle.
   *
   * The cobra connector is *not* a flat single square (that's the collar
   * default). Each half is one of two folded mounts mirroring its SCAD jig:
   *   - `mount: "fold"` — the strap folds back around the cobra bar, two
   *     squares `insetIn` apart stacking into **4 screws**. Used by the
   *     leash's cobra **male** end (`leash_jig_2ft_cobra_end.scad`, 4" inset).
   *   - `mount: "capture"` — the female sits between two stacked 2-hole pairs
   *     `insetIn` apart, **2 screws** clamping it. Used by the belt loop's
   *     cobra **female** (`leash_jig_belt_loop_9in.scad`, pairs at 2.5"/4.5").
   * Omit `mount` for a flat single-square buckle (collars/straps).
   */
  buckle?: {
    type: "cobraBuckle" | "quickReleaseBuckle";
    half?: "male" | "female";
    mount?: "fold" | "capture";
    /** Inset/gap (inches) between the two squares (fold) or pairs (capture). */
    insetIn?: number;
  };
  /**
   * Threaded, floating O-rings at these fractions of the finished length
   * (0..1). No holes — they slide on the strap (cross-body leash hook points).
   */
  orings?: number[];
  /** Double-ring hook points fastened at these fractions of length (0..1). */
  doubleRings?: number[];
}

/**
 * One fold in the assembled strap, described in FLAT strap coordinates so the
 * assembled curve shares one coordinate system with {@link Hole} positions.
 *
 * A fold is the strap **wrapping a post**: it comes in along the body, wraps a
 * post of radius `postRadiusMm` (the carabiner bar ≈ 2 mm; a springy hand loop
 * is a larger post) by a little **more than 180°**, and the doubled-back strap
 * comes back alongside itself so the two squares of holes (at `atMm ± gap/2`)
 * line up on top of each other — 4 Chicago screws through both layers. The
 * extra few degrees past 180° angle the returning leg in so the squares meet.
 * `atMm` is the flat midpoint between the squares; `gapMm` is the flat distance
 * between them (the material that goes around the post). A marker glyph
 * (carabiner / loop) is dropped at the wrap.
 */
interface Fold {
  atMm: number;
  gapMm: number;
  postRadiusMm: number;
  markerType: string;
  markerLabel: string;
}

const DEG = Math.PI / 180;

/**
 * Build the *assembled* bend path from the FLAT strap + its folds. The strap is
 * walked along its centerline from 0 to `totalLenMm`, so **centerline distance
 * equals flat-x** — that's what projects the real {@link Hole} positions onto
 * the curve so each fold's two squares lie on the two doubled-back layers,
 * directly across from each other, exactly like the jig.
 *
 * Each fold is a **simple 180° hairpin around a post** of radius
 * `postRadiusMm`: the strap runs out, wraps the post (the carabiner bar ≈ 2 mm;
 * the springy hand loop a larger post that holds the opening), and comes
 * straight back alongside itself. The two legs are `gap/2` long, so the two
 * squares (at `atMm ± gap/2`) sit opposite each other on the two layers — 4
 * Chicago screws through both. The arc consumes `π·post`; the legs make up the
 * rest of the gap.
 */
export function buildAssembly(
  totalLenMm: number,
  widthMm: number,
  folds: Fold[],
): BendPath {
  const segments: BendSegment[] = [];
  const markers: PathMarker[] = [];
  const ordered = [...folds].sort((a, b) => a.atMm - b.atMm);

  let s = 0; // cumulative flat distance laid down so far
  for (const f of ordered) {
    const arcLen = f.postRadiusMm * Math.PI; // 180° around the post
    // The fold spans the flat gap: leg out + arc + leg back, centered on atMm.
    const legLen = Math.max(0, (f.gapMm - arcLen) / 2);
    const foldLen = 2 * legLen + arcLen;

    const straightBefore = f.atMm - foldLen / 2 - s;
    if (straightBefore > 0) {
      segments.push(straight(straightBefore));
      s += straightBefore;
    }
    if (legLen > 0) segments.push(straight(legLen)); // leg out to the post
    s += legLen;
    markers.push({ type: f.markerType, sMm: s + arcLen / 2, label: f.markerLabel });
    segments.push(arc(f.postRadiusMm, 180)); // wrap the post
    s += arcLen;
    if (legLen > 0) segments.push(straight(legLen)); // doubled leg back
    s += legLen;
  }
  const tail = totalLenMm - s;
  if (tail > 0) segments.push(straight(tail));

  return { id: "assembled", segments, widthMm, caption: "Assembled", markers };
}

/** Collars wrap into a near-circle (the neck circumference) with a buckle. */
function buildCollarAssembly(spec: StrapSpec, bodyFlatSpanMm: number, widthMm: number): BendPath {
  const bodyMm = Math.max(bodyFlatSpanMm, widthMm * 4);
  const segments: BendSegment[] = [];
  const markers: PathMarker[] = [];
  let s = 0;
  const add = (seg: BendSegment) => {
    segments.push(seg);
    s += seg.kind === "straight" ? seg.lengthMm : seg.radiusMm * Math.abs(seg.sweepDeg) * (Math.PI / 180);
  };
  if (spec.buckle) {
    add(straight(parts[spec.buckle.type].wrapLengthMm));
    markers.push({ type: spec.buckle.type, sMm: s, label: "Buckle" });
  }
  add(arc(bodyMm / (2 * Math.PI), 320));
  if (spec.handleLoop) add(arc(Math.max(inches(spec.handleLoop.offsetIn) / Math.PI, widthMm), 160));
  return { id: "assembled", segments, widthMm, caption: "Assembled", markers };
}

/**
 * How far a given end's *measurement reference point* sits **outward** of its
 * flat strap end, mm (positive = past the flat end, away from the body;
 * negative = inside the body). The intended length is measured reference-to-
 * reference, so the flat-end span is `finishedLength − nearOut − farOut`.
 *
 *   - carabiner end → reference is the carabiner **tip**, `reach` past the
 *     flat end (positive);
 *   - handle loop → reference is the **jig center (fold)**, `inset/2` inside
 *     the flat end (negative);
 *   - buckle → reference is the buckle bar at the flat end (≈0).
 */
function endRefOutMm(spec: StrapSpec, side: "near" | "far"): number {
  const reach = parts.swivelCarabiner.barReachMm;
  if (side === "near") {
    if (spec.nearEndLoop) return reach;
    if (spec.handleLoop) return -inches(spec.handleLoop.offsetIn) / 2;
    // Cobra male fold: reference is the fold/bar center, `inset/2` inside the
    // flat end (like a handle loop). Flat buckle/capture reference the bar ≈0.
    if (spec.buckle?.mount === "fold")
      return -inches(spec.buckle.insetIn ?? END_LOOP_INSET_IN.cobra) / 2;
    if (spec.buckle) return 0;
    return 0;
  }
  if (spec.endLoop) return reach;
  return 0;
}

/**
 * How far an end's *physical finished tip* sits past its measurement reference
 * point, mm (≥ 0). The measured tip-to-tip length is `finishedLength` plus this
 * for each end:
 *
 *   - carabiner end → the tip IS the reference (the carabiner tip), so 0.
 *   - handle loop → the reference is the fold/jig center, but the open springy
 *     loop bulges forward of the fold by ~the loop radius (the same `loopR` the
 *     assembled view arcs with: `inset / 2π`, floored at the strap width).
 *   - buckle / none → the end is the tip, so 0.
 */
function endTipBeyondRefMm(spec: StrapSpec, side: "near" | "far"): number {
  const widthMm = spec.widthMm ?? STRAP_WIDTH_MM;
  const loopApex = (offsetIn: number) => Math.max(inches(offsetIn) / (2 * Math.PI), widthMm);
  if (side === "near") {
    if (spec.nearEndLoop) return 0;
    if (spec.handleLoop) return loopApex(spec.handleLoop.offsetIn);
    return 0;
  }
  if (spec.endLoop) return 0;
  return 0;
}

/** Evaluate a spec into drawable, to-scale geometry with computed counts. */
export function buildStrap(spec: StrapSpec): StrapRender {
  const widthMm = spec.widthMm ?? STRAP_WIDTH_MM;
  const finishedLengthMm = inches(spec.finishedLengthIn);
  const holes: Hole[] = [];
  const hardware: HardwareItem[] = [];

  // Anchor the layout on the measurement reference points so the intended
  // length is exact. The flat strap runs from `nearFlatX` (near end) to
  // `farFlatX`; reference points sit `refOut` outward of each flat end and are
  // `finishedLengthMm` apart.
  const nearOut = endRefOutMm(spec, "near");
  const farOut = endRefOutMm(spec, "far");
  const bodyFlatSpan = finishedLengthMm - nearOut - farOut;
  const nearFlatX = 0;
  const farFlatX = bodyFlatSpan;

  let cutLengthMm = bodyFlatSpan;

  // Near end (nearFlatX): buckle and/or handle loop punch up from here (+X).
  if (spec.buckle) {
    const { type, half, mount, insetIn } = spec.buckle;
    const halfLabel = half === "male" ? " (male)" : half === "female" ? " (female)" : "";
    const baseLabel = type === "cobraBuckle" ? "Cobra buckle" : "Quick-release buckle";
    if (mount === "fold") {
      // Cobra male: the strap folds back around the cobra bar — two squares
      // `insetIn` apart stack into 4 screws (`buckleFold` is in the FOLDED set).
      const inset = insetIn ?? END_LOOP_INSET_IN.cobra;
      const { holes: loopHoles, foldX, flatConsumedMm } = handleLoop(nearFlatX, 1, inset, "buckleFold");
      holes.push(...loopHoles);
      hardware.push({ type, x: foldX, label: baseLabel + halfLabel });
      cutLengthMm += flatConsumedMm;
    } else if (mount === "capture") {
      // Cobra female: clamped between two stacked 2-hole pairs `insetIn` apart
      // (2 screws). `buckleCapture` is in the FOLDED set so each stacked pair
      // counts as one screw.
      const inset = inches(insetIn ?? 2);
      const p0 = nearFlatX + EDGE_TO_CENTER_MM;
      holes.push(...twoHolePair(p0, "buckleCapture"));
      holes.push(...twoHolePair(p0 + inset, "buckleCapture"));
      hardware.push({ type, x: p0 + inset / 2, label: baseLabel + halfLabel });
      cutLengthMm += inset;
    } else {
      // Flat single square fastens the strap around the buckle bar (collars).
      holes.push(...offsetSquare(nearFlatX, 1, 0, "buckle"));
      hardware.push({ type, x: nearFlatX, label: baseLabel + halfLabel });
      cutLengthMm += parts[type].wrapLengthMm;
    }
  }

  if (spec.handleLoop) {
    // Two-square fold (end square + a square `offsetIn` in), folded
    // square-onto-square → 4 finished screws. Matches the end-loop fold and
    // `scad/leash_jig_handle_loop.scad`. The jig center (fold) is the
    // measurement reference for this end.
    const { holes: loopHoles, foldX, flatConsumedMm } = handleLoop(
      nearFlatX,
      1,
      spec.handleLoop.offsetIn,
      "handleLoop",
    );
    holes.push(...loopHoles);
    hardware.push({ type: "loopFold", x: foldX, label: "Handle loop" });
    cutLengthMm += flatConsumedMm;
  }

  if (spec.nearEndLoop) {
    const insetIn = END_LOOP_INSET_IN[spec.nearEndLoop.inset];
    // Flat end at nearFlatX; the two squares run toward +X (into the body).
    const { holes: loopHoles, foldX, flatConsumedMm } = endLoop(nearFlatX, 1, insetIn, "nearEndLoop");
    holes.push(...loopHoles);
    // Swivel carabiner at the center of the jig (fold midpoint between squares).
    hardware.push({ type: "swivelCarabiner", x: foldX, label: "Swivel carabiner" });
    cutLengthMm += flatConsumedMm;
  }

  // Far end: flat end at farFlatX; squares run toward −X (into body).
  if (spec.endLoop) {
    const insetIn = END_LOOP_INSET_IN[spec.endLoop.inset];
    const { holes: loopHoles, foldX, flatConsumedMm } = endLoop(
      farFlatX,
      -1,
      insetIn,
      "endLoop",
    );
    holes.push(...loopHoles);
    // Carabiner at the center of the jig (fold midpoint between the squares).
    hardware.push({ type: "swivelCarabiner", x: foldX, label: "Swivel carabiner" });
    cutLengthMm += flatConsumedMm;
  }

  // Threaded O-rings (floating hook points — no holes). Fractions span the body.
  for (const frac of spec.orings ?? []) {
    hardware.push({
      type: "oring",
      x: nearFlatX + bodyFlatSpan * frac,
      label: '1" O-ring',
    });
  }

  // Double-ring hook points (fastened — one square each).
  for (const frac of spec.doubleRings ?? []) {
    const x = nearFlatX + bodyFlatSpan * frac;
    holes.push(...offsetSquare(x, 1, 0, "doubleRing"));
    hardware.push({ type: "doubleRing", x, label: "Double ring" });
  }

  const count = (t: HardwareItem["type"]) => hardware.filter((h) => h.type === t).length;

  // Folded loops punch 8 holes that stack into 4 screws (one screw per pair of
  // layers). The cobra male fold (`buckleFold`) stacks the same way; the cobra
  // female capture (`buckleCapture`) stacks two 2-hole pairs into 2 screws.
  // Non-loop squares (flat buckle, double-ring) are 1 screw per hole.
  const FOLDED = new Set(["endLoop", "nearEndLoop", "handleLoop", "buckleFold", "buckleCapture"]);
  const chicagoScrews = holes.reduce(
    (n, h) => n + (FOLDED.has(h.feature) ? 0.5 : 1),
    0,
  );

  // ── Assembled curve ──────────────────────────────────────────────────────
  // Build one 180° fold per folded feature, placed at the FLAT midpoint of its
  // two squares so the assembled curve shares the holes' coordinate system and
  // the two squares overlap at the fold. Radius: a carabiner end wraps tight
  // around the bar; a springy grip loop holds a modest, hand-proportional
  // opening (a fraction of its fold offset, floored at a strap width).
  const featureFold = (feature: string): { atMm: number; gapMm: number } => {
    const xs = holes.filter((h) => h.feature === feature).map((h) => h.x);
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    return { atMm: (lo + hi) / 2, gapMm: hi - lo };
  };
  // Post the strap wraps: a small, fixed post (the carabiner bar ≈ 4 mm radius)
  // at BOTH ends — a tight 180° hairpin. The handle loop reads the same as the
  // carabiner end; only the doubled-leg length differs (set by each gap).
  const postR = parts.swivelCarabiner.barDiameterMm / 2; // 4 mm
  const mkFold = (feature: string, markerType: string, markerLabel: string): Fold => {
    const { atMm, gapMm } = featureFold(feature);
    return { atMm, gapMm, postRadiusMm: postR, markerType, markerLabel };
  };
  const folds: Fold[] = [];
  if (spec.handleLoop) folds.push(mkFold("handleLoop", "loopFold", "Handle loop"));
  if (spec.nearEndLoop) folds.push(mkFold("nearEndLoop", "swivelCarabiner", "Swivel carabiner"));
  if (spec.endLoop) folds.push(mkFold("endLoop", "swivelCarabiner", "Swivel carabiner"));
  // The cobra male folds back around its bar, same hairpin as a carabiner end.
  if (spec.buckle?.mount === "fold") folds.push(mkFold("buckleFold", "cobraBuckle", "Cobra buckle (male)"));

  // The assembled curve is walked in the HOLES' flat coordinate frame (so holes
  // project correctly), which spans 0 → max hole x — not the BOM `cutLengthMm`
  // (that includes wrap allowances in a different frame). The cut end sits one
  // `edge_to_center` past the last hole row, exactly like the jig — no extra
  // stub (that's the "ton of space between the end and the hole" to avoid).
  const maxHoleX = holes.reduce((m, h) => Math.max(m, h.x), 0);
  const assemblyLenMm = maxHoleX + EDGE_TO_CENTER_MM;
  const assembly =
    spec.kind === "collar"
      ? buildCollarAssembly(spec, bodyFlatSpan, widthMm)
      : buildAssembly(assemblyLenMm, widthMm, folds);

  // Real assembled tip-to-tip: what you'd measure on the finished unit, end to
  // end. `finishedLengthMm` is a reference-to-reference figure (carabiner tip ↔
  // handle-loop jig center); the physical tips sit a little past each reference
  // — the open springy grip loop bulges forward of its fold by ~the loop radius
  // (a carabiner tip IS its own reference, so it adds nothing more). Sum those
  // forward extents onto the finished length.
  const tipToTipMm = finishedLengthMm + endTipBeyondRefMm(spec, "near") + endTipBeyondRefMm(spec, "far");

  return {
    slug: spec.slug,
    variant: spec.variant,
    widthMm,
    cutLengthMm,
    finishedLengthMm,
    tipToTipMm,
    holes,
    hardware,
    assembly,
    counts: {
      chicagoScrews,
      swivelCarabiners: count("swivelCarabiner"),
      orings: count("oring"),
      // A split cobra connector (male on the leash, female on the belt loop)
      // is one purchased buckle — count the pair on the male/undivided half
      // only, never the female half, so the two parts together total 1.
      cobraBuckles: hardware.filter(
        (h) => h.type === "cobraBuckle" && !h.label.endsWith("(female)"),
      ).length,
      quickReleaseBuckles: count("quickReleaseBuckle"),
      doubleRings: count("doubleRing"),
    },
  };
}
