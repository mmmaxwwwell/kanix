/**
 * Bend-path → SVG renderer. Turns a {@link BendPath} (the curved, assembled
 * strap from {@link buildAssembly}) into a ribbon outline path and a fitted
 * viewBox, optionally projected to an oblique 2.5D view ("viewed at an angle
 * from the side and rotated around"). Shared by:
 *   - `StrapDiagram.astro` (the on-page assembled figure), and
 *   - the docs generator (`packaging/leash-jigs/`) for per-step illustrations.
 *
 * Pure functions returning plain data/strings — no DOM, no framework. Keeps the
 * geometry (bend.ts) and the drawing (here) separate so a future Three.js or
 * OpenSCAD consumer can reuse the same walked path.
 */

import {
  type BendPath,
  type Point,
  type Vertex,
  walkPath,
  ribbonEdges,
  projectOblique,
  pointAtDistance,
  bounds,
} from "./bend.ts";

export interface RenderedMarker {
  type: string;
  label?: string;
  x: number;
  y: number;
}

/** A punch hole projected onto the curved ribbon. */
export interface RenderedHole {
  x: number;
  y: number;
  feature: string;
}

/** A flat hole to project: distance along the strap + lateral offset. */
export interface FlatHole {
  /** Distance along the strap centerline (flat-x == arc length), mm. */
  x: number;
  /** Lateral offset from the centerline, mm. */
  y: number;
  feature: string;
}

export interface RenderedRibbon {
  /** SVG path `d` for the strap ribbon (closed outline). */
  ribbonPath: string;
  /** SVG path `d` for the centerline (dashed seam / fold reference). */
  centerPath: string;
  /** Fitted viewBox `"minX minY w h"` with padding. */
  viewBox: string;
  /** Projected centerline endpoints (for placing hardware glyphs). */
  start: Point;
  end: Point;
  /** Projected hardware/feature markers along the path. */
  markers: RenderedMarker[];
  /** Projected punch holes (when `opts.holes` is supplied). */
  holes: RenderedHole[];
}

/**
 * Place a flat hole on the walked ribbon: find the centerline point at distance
 * `x` and offset it by `y` along the local normal (so the two squares of a fold
 * land on top of each other once the strap doubles back).
 */
function projectHole(verts: Vertex[], h: FlatHole): Point {
  const DEG = Math.PI / 180;
  // Find the heading at distance x by locating the bracketing vertices.
  let heading = verts.length ? verts[verts.length - 1].headingDeg : 0;
  for (let i = 1; i < verts.length; i++) {
    if (verts[i].sMm >= h.x) {
      heading = verts[i].headingDeg;
      break;
    }
  }
  const c = pointAtDistance(verts, h.x);
  const nx = Math.cos(heading * DEG + Math.PI / 2);
  const ny = Math.sin(heading * DEG + Math.PI / 2);
  return { x: c.x + nx * h.y, y: c.y + ny * h.y };
}

const fmt = (n: number) => n.toFixed(2);

function toPathD(points: Point[], close: boolean): string {
  if (points.length === 0) return "";
  const head = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  const rest = points.slice(1).map((p) => `L ${fmt(p.x)} ${fmt(p.y)}`);
  return [head, ...rest, ...(close ? ["Z"] : [])].join(" ");
}

/**
 * Render an assembled bend path to SVG ribbon + centerline paths in a fitted,
 * padded viewBox. `oblique` applies the side-angle projection; set false for a
 * flat top-down ribbon.
 */
export function renderRibbon(
  path: BendPath,
  opts: {
    oblique?: boolean;
    tiltDeg?: number;
    shear?: number;
    padMm?: number;
    /** Flat holes to project onto the curved ribbon (the two squares per fold). */
    holes?: FlatHole[];
  } = {},
): RenderedRibbon {
  const { oblique = true, tiltDeg = 30, shear = 0.55, padMm = 14, holes = [] } = opts;

  const verts = walkPath(path);
  const { left, right } = ribbonEdges(verts, path.widthMm);

  const project = (p: Point): Point => (oblique ? projectOblique(p, tiltDeg, shear) : p);

  const leftP = left.map(project);
  const rightP = right.map(project);
  const centerP = verts.map((v) => project({ x: v.x, y: v.y }));

  // Ribbon outline = left edge forward, right edge back.
  const outline = [...leftP, ...rightP.slice().reverse()];
  const ribbonPath = toPathD(outline, true);
  const centerPath = toPathD(centerP, false);

  const markers: RenderedMarker[] = (path.markers ?? []).map((m) => {
    const p = project(pointAtDistance(verts, m.sMm));
    return { type: m.type, label: m.label, x: p.x, y: p.y };
  });

  const renderedHoles: RenderedHole[] = holes.map((hl) => {
    const p = project(projectHole(verts, hl));
    return { x: p.x, y: p.y, feature: hl.feature };
  });

  const b = bounds([...outline, ...centerP, ...markers, ...renderedHoles]);
  const minX = b.minX - padMm;
  const minY = b.minY - padMm;
  const w = b.maxX - b.minX + 2 * padMm;
  const h = b.maxY - b.minY + 2 * padMm;

  return {
    ribbonPath,
    centerPath,
    viewBox: `${fmt(minX)} ${fmt(minY)} ${fmt(w)} ${fmt(h)}`,
    start: centerP[0],
    end: centerP[centerP.length - 1],
    markers,
    holes: renderedHoles,
  };
}
