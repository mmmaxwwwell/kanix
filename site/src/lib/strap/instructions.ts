/**
 * Build instructions — the single computed source of "how this unit is made",
 * derived from a {@link StrapSpec} + its {@link StrapRender}. Consumed by both
 * surfaces so they never drift:
 *   - the on-page "How it's built" section (`BuildInstructions.astro`), and
 *   - the downloadable build sheets (`packaging/leash-jigs/generate.js`).
 *
 * Nothing here is hand-authored prose-as-data: cut length, jig list, and screw
 * counts come straight from the parametric model.
 */

import {
  END_LOOP_INSET_IN,
  HOLE_PITCH_MM,
  mmToIn,
  type StrapRender,
  type StrapSpec,
} from "./model.ts";

/** One printable hole-punch jig the unit needs. */
export interface JigSpec {
  /** Stable id, e.g. "carabiner-end", "handle-loop", "buckle". */
  id: string;
  /** Human label. */
  label: string;
  /** Inches between the two squares (0 for a single-square buckle jig). */
  insetIn: number;
  /** Two-square fold loop, or a single buckle square. */
  kind: "endLoop" | "handleLoop" | "buckle";
  /**
   * STL filename under `site/public/models/` for the canonical fixture that
   * matches this jig, if one exists (for the download link). The jig geometry
   * is generated reproducibly by `packaging/leash-jigs`; these are the
   * pre-rendered equivalents shipped with the site.
   */
  stl?: string;
}

/** A single assembly step (punch / fold / screw). */
export interface BuildStep {
  title: string;
  detail: string;
}

/**
 * One row of punch holes in the hole-position template: a pair of holes at the
 * same distance along the strap, `HOLE_PITCH_MM` apart laterally. Distances are
 * measured from the strap's near (origin) end so the unit can be marked out
 * with a tape if the printed jig isn't used.
 */
export interface HoleRow {
  /** Distance of the row from the near (origin) end of the cut strap, mm. */
  fromEndMm: number;
  fromEndIn: number;
  /** Lateral spacing between the row's two holes, mm (the strap-width pitch). */
  lateralPitchMm: number;
}

/** The full hole template for the unit: every punch row, in order along the strap. */
export interface HoleMap {
  /** Hole diameter to punch, mm. */
  holeDiameterMm: number;
  /** Row-to-row pitch within a 4-hole square, mm. */
  squareRowPitchMm: number;
  /** Every row, sorted by distance from the near end. */
  rows: HoleRow[];
}

export interface BuildInstructions {
  /** Cut length of BioThane, inches and mm. */
  cutLengthIn: number;
  cutLengthMm: number;
  widthMm: number;
  /** How the headline measurement reads. */
  measurement: string;
  /** Jigs to print. */
  jigs: JigSpec[];
  /** The parametric hole-position template (distances between all holes). */
  holeMap: HoleMap;
  /** Ordered build steps. */
  steps: BuildStep[];
  /** Hardware tally lines. */
  hardware: string[];
}

/** Punch-hole diameter, mm (matches `hole_d` in scad/lib/leash-jig.scad). */
const HOLE_DIAMETER_MM = 6;

/**
 * Collapse a render's holes into an ordered template of rows. Holes come in
 * lateral pairs at the same X (a row); we group by rounded X, list each row's
 * distance from the near end and its lateral pitch, sorted along the strap.
 */
export function holeMapFor(render: StrapRender): HoleMap {
  const byRow = new Map<number, number[]>(); // rounded x → lateral ys
  for (const h of render.holes) {
    const key = Math.round(h.x * 10) / 10;
    (byRow.get(key) ?? byRow.set(key, []).get(key)!).push(h.y);
  }
  const rows: HoleRow[] = [...byRow.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([x, ys]) => {
      const lateral = ys.length > 1 ? Math.max(...ys) - Math.min(...ys) : HOLE_PITCH_MM;
      return { fromEndMm: x, fromEndIn: mmToIn(x), lateralPitchMm: lateral };
    });
  return { holeDiameterMm: HOLE_DIAMETER_MM, squareRowPitchMm: HOLE_PITCH_MM, rows };
}

/** Map the canonical pre-rendered fixture STL for a jig, when one exists. */
function fixtureStl(kind: JigSpec["kind"], insetIn: number): string | undefined {
  if (kind === "endLoop" && insetIn === 3) return "leash_jig_2ft_carabiner_end.stl";
  if (kind === "endLoop" && insetIn === 4) return "leash_jig_2ft_cobra_end.stl";
  if (kind === "handleLoop" && insetIn === 12) return "leash_jig_handle_loop.stl";
  return undefined; // generated on demand by packaging/leash-jigs
}

/** Derive the jigs a spec needs from its features. */
export function jigsForSpec(spec: StrapSpec): JigSpec[] {
  const jigs: JigSpec[] = [];
  if (spec.endLoop) {
    const insetIn = END_LOOP_INSET_IN[spec.endLoop.inset];
    jigs.push({ id: "carabiner-end", label: "Carabiner end", insetIn, kind: "endLoop", stl: fixtureStl("endLoop", insetIn) });
  }
  if (spec.nearEndLoop) {
    const insetIn = END_LOOP_INSET_IN[spec.nearEndLoop.inset];
    jigs.push({ id: "near-carabiner-end", label: "Near carabiner end", insetIn, kind: "endLoop", stl: fixtureStl("endLoop", insetIn) });
  }
  if (spec.handleLoop) {
    jigs.push({
      id: "handle-loop",
      label: "Handle loop",
      insetIn: spec.handleLoop.offsetIn,
      kind: "handleLoop",
      stl: fixtureStl("handleLoop", spec.handleLoop.offsetIn),
    });
  }
  if (spec.buckle) {
    jigs.push({ id: "buckle", label: "Buckle square", insetIn: 0, kind: "buckle" });
  }
  return jigs;
}

/** Build the full computed instructions for a unit. */
export function buildInstructions(spec: StrapSpec, render: StrapRender): BuildInstructions {
  const jigs = jigsForSpec(spec);

  const steps: BuildStep[] = [
    {
      title: "Cut",
      detail: `Cut ${(render.cutLengthMm / 10).toFixed(1)} cm (${render.cutLengthMm.toFixed(0)} mm) of ${render.widthMm.toFixed(1)} mm BioThane.`,
    },
    {
      title: "Punch",
      detail: "Feed the strap through each jig so the end square sits flush with the strap end, then punch every hole with a 6 mm punch.",
    },
  ];
  for (const j of jigs) {
    if (j.kind === "endLoop") {
      steps.push({
        title: `Fold the ${j.label.toLowerCase()}`,
        detail: `Fold the strap around the swivel carabiner's bar at the midpoint so the two squares' holes line up, then pass one Chicago screw through each of the 4 aligned hole stacks.`,
      });
    } else if (j.kind === "handleLoop") {
      steps.push({
        title: "Fold the handle loop",
        detail: `Fold the end square back onto the second square (${(j.insetIn * 2.54).toFixed(1)} cm in) so the holes align, forming the grip loop. 4 Chicago screws.`,
      });
    } else {
      steps.push({
        title: "Fasten the buckle",
        detail: "Wrap the strap around the buckle bar and fasten the square with Chicago screws.",
      });
    }
  }

  const hardware: string[] = [`${render.counts.chicagoScrews} Chicago screws`];
  if (render.counts.swivelCarabiners)
    hardware.push(`${render.counts.swivelCarabiners} Kanix-engraved swivel carabiner${render.counts.swivelCarabiners > 1 ? "s" : ""}`);
  if (render.counts.cobraBuckles) hardware.push(`${render.counts.cobraBuckles} cobra buckle`);
  if (render.counts.quickReleaseBuckles) hardware.push(`${render.counts.quickReleaseBuckles} quick-release buckle`);
  if (render.counts.orings) hardware.push(`${render.counts.orings} O-rings`);
  if (render.counts.doubleRings) hardware.push(`${render.counts.doubleRings} double ring${render.counts.doubleRings > 1 ? "s" : ""}`);

  return {
    cutLengthIn: mmToIn(render.cutLengthMm),
    cutLengthMm: render.cutLengthMm,
    widthMm: render.widthMm,
    measurement:
      spec.kind === "collar"
        ? `Made to a ${(spec.finishedLengthIn * 2.54).toFixed(0)} cm neck circumference.`
        : `Finished length ${(spec.finishedLengthIn * 2.54).toFixed(0)} cm — carabiner tip to the opposite end's jig center.`,
    jigs,
    holeMap: holeMapFor(render),
    steps,
    hardware,
  };
}
