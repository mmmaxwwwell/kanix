/**
 * Strap bend-path model — represents a flat strap of known length given a
 * *curve* by wrapping/folding it around features (a carabiner swivel bar of
 * diameter D, a sharp fold-back, a buckle bar). The strap centerline is walked
 * as an ordered list of {@link BendSegment}s — `straight(len)` advances along
 * the current heading; `arc(radius, sweepDeg)` bends the heading while tracing
 * a constant-radius curve. Walking the list yields a 2D polyline of the
 * centerline plus the heading at each vertex.
 *
 * This is the shared primitive the user asked for: "the jig length wrapped
 * around a bar x mm in diameter by some string of numbers representing angular
 * rate." One model drives three consumers:
 *
 *   1. the *assembled* schematic view ({@link StrapDiagram}) — draw the ribbon
 *      with its real curl around carabiners / fold into a grip loop;
 *   2. per-step build-instruction illustrations (the docs generator) — each
 *      fabrication step is a partial bend-path snapshot;
 *   3. any future preview / OpenSCAD export.
 *
 * Lengths are millimetres; angles are degrees. Pure geometry — no rendering.
 * `model.ts` builds {@link BendPath}s from a {@link StrapSpec}; renderers turn a
 * path into ribbon outlines and optionally project it (oblique/isometric).
 */

// ─── Segment primitives ──────────────────────────────────────────────────────

/** Go forward `lengthMm` along the current heading (no turn). */
export interface StraightSegment {
  kind: "straight";
  lengthMm: number;
}

/**
 * Trace a circular arc: bend the heading by `sweepDeg` (positive = left/CCW)
 * along a curve of `radiusMm`. The arc length consumed is `radius · |sweep|`.
 * A fold over a bar of diameter D is `arc(D/2, ±180)`; a sharp crease is a
 * small radius (~strap thickness) at ±180.
 */
export interface ArcSegment {
  kind: "arc";
  radiusMm: number;
  sweepDeg: number;
}

export type BendSegment = StraightSegment | ArcSegment;

export const straight = (lengthMm: number): StraightSegment => ({
  kind: "straight",
  lengthMm,
});
export const arc = (radiusMm: number, sweepDeg: number): ArcSegment => ({
  kind: "arc",
  radiusMm,
  sweepDeg,
});

/** A point of interest along the path, at a cumulative centerline distance. */
export interface PathMarker {
  /** What sits here (e.g. "swivelCarabiner", "loopFold"). */
  type: string;
  /** Cumulative centerline distance from the start, mm. */
  sMm: number;
  /** Human label. */
  label?: string;
}

/** A named, drawable bent strap (one finished assembly, or one build step). */
export interface BendPath {
  /** Short id for the consumer (e.g. "assembled", "step-2-fold"). */
  id: string;
  /** Ordered centerline segments. */
  segments: BendSegment[];
  /** Strap width, mm — renderers offset the centerline by ±width/2. */
  widthMm: number;
  /** Starting heading, degrees (0 = +X). Defaults to 0. */
  startHeadingDeg?: number;
  /** Optional human caption (used by the docs step illustrations). */
  caption?: string;
  /** Hardware / feature markers placed at centerline distances. */
  markers?: PathMarker[];
}

/**
 * Interpolate the (x,y) point at cumulative centerline distance `sMm` along a
 * walked polyline. Used to place markers (carabiner, fold) on the curved path.
 */
export function pointAtDistance(vertices: Vertex[], sMm: number): Point {
  if (vertices.length === 0) return { x: 0, y: 0 };
  if (sMm <= 0) return { x: vertices[0].x, y: vertices[0].y };
  for (let i = 1; i < vertices.length; i++) {
    if (vertices[i].sMm >= sMm) {
      const a = vertices[i - 1];
      const b = vertices[i];
      const span = b.sMm - a.sMm || 1;
      const t = (sMm - a.sMm) / span;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  const last = vertices[vertices.length - 1];
  return { x: last.x, y: last.y };
}

// ─── Walking the path ────────────────────────────────────────────────────────

export interface Vertex {
  x: number;
  y: number;
  /** Heading at this vertex, degrees. */
  headingDeg: number;
  /** Cumulative centerline distance from the start, mm. */
  sMm: number;
}

const DEG = Math.PI / 180;

/**
 * Walk a bend path into a centerline polyline. Arcs are flattened into short
 * straight chords (`arcStepDeg` per chord) so a single point list can be
 * offset and projected uniformly. Returns vertices in path order.
 */
export function walkPath(path: BendPath, arcStepDeg = 6): Vertex[] {
  let x = 0;
  let y = 0;
  let heading = (path.startHeadingDeg ?? 0) * DEG;
  let s = 0;
  const out: Vertex[] = [{ x, y, headingDeg: heading / DEG, sMm: s }];

  const push = () => out.push({ x, y, headingDeg: heading / DEG, sMm: s });

  for (const seg of path.segments) {
    if (seg.kind === "straight") {
      x += Math.cos(heading) * seg.lengthMm;
      y += Math.sin(heading) * seg.lengthMm;
      s += seg.lengthMm;
      push();
      continue;
    }
    // Arc: center is perpendicular-left of the heading (sweep sign picks side).
    const sign = Math.sign(seg.sweepDeg) || 1;
    const sweep = Math.abs(seg.sweepDeg) * DEG;
    const r = seg.radiusMm;
    // Center sits `r` to the left (sign +) of the current heading.
    const cx = x + Math.cos(heading + (sign * Math.PI) / 2) * r;
    const cy = y + Math.sin(heading + (sign * Math.PI) / 2) * r;
    // Angle from center to the current point.
    let phi = Math.atan2(y - cy, x - cx);
    const steps = Math.max(1, Math.ceil((seg.sweepDeg === 0 ? 0 : Math.abs(seg.sweepDeg)) / arcStepDeg));
    const dPhi = (sign * sweep) / steps;
    for (let i = 0; i < steps; i++) {
      phi += dPhi;
      x = cx + Math.cos(phi) * r;
      y = cy + Math.sin(phi) * r;
      heading += dPhi;
      s += r * Math.abs(dPhi);
      push();
    }
  }
  return out;
}

/** Total centerline length of a path, mm (sum of segment lengths). */
export function pathLengthMm(path: BendPath): number {
  return path.segments.reduce(
    (acc, seg) =>
      acc + (seg.kind === "straight" ? seg.lengthMm : seg.radiusMm * Math.abs(seg.sweepDeg) * DEG),
    0,
  );
}

// ─── Ribbon outline (offset the centerline by ±width/2) ──────────────────────

export interface Point {
  x: number;
  y: number;
}

/**
 * Offset a walked centerline into the two strap edges. Returns `{ left, right }`
 * point lists; a renderer draws the ribbon as `left ++ reverse(right)`.
 */
export function ribbonEdges(vertices: Vertex[], widthMm: number): { left: Point[]; right: Point[] } {
  const half = widthMm / 2;
  const left: Point[] = [];
  const right: Point[] = [];
  for (const v of vertices) {
    const h = v.headingDeg * DEG;
    const nx = Math.cos(h + Math.PI / 2);
    const ny = Math.sin(h + Math.PI / 2);
    left.push({ x: v.x + nx * half, y: v.y + ny * half });
    right.push({ x: v.x - nx * half, y: v.y - ny * half });
  }
  return { left, right };
}

// ─── Oblique / isometric projection (for the "viewed at an angle" render) ────

/**
 * Project a flat (X,Y) point to an oblique 2.5D view: tilt the strap back by
 * `tiltDeg` (foreshorten Y) and apply a cabinet-style shear so the ribbon
 * reads as a 3D object viewed from the side and rotated around. Pure 2D output.
 */
export function projectOblique(p: Point, tiltDeg = 30, shear = 0.5): Point {
  const t = Math.cos(tiltDeg * DEG); // Y foreshortening
  return { x: p.x + p.y * shear * (1 - t), y: p.y * t };
}

/** Axis-aligned bounds of a set of points (for SVG viewBox fitting). */
export function bounds(points: Point[]): { minX: number; minY: number; maxX: number; maxY: number } {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}
