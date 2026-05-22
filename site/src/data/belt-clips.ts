import type { BeltClip } from '../lib/editor/types';
import { loadHoles } from '../lib/build-helpers/load-holes';

function makeBeltClip(
  grid: BeltClip['grid'],
  beltWidth: BeltClip['beltWidth'],
): BeltClip {
  const tag = `${grid}_${beltWidth}mm`;
  const holesJsonPath = `scad/belt_clip_${tag}.holes.json`;
  const { holes, beltMountHoles } = loadHoles(holesJsonPath);

  return {
    kind: 'belt-clip',
    slug: `belt-clip-${grid}-${beltWidth}`,
    name: `Kanix Belt Clip ${grid} (${beltWidth}mm)`,
    grid,
    beltWidth,
    scadFile: `scad/belt_clip_${tag}.scad`,
    stlFile: `belt_clip_${tag}.stl`,
    holes,
    beltMountHoles,
  };
}

/**
 * Editor-supported belt-clip registry. Four entries covering all
 * non-deprecated grid × belt-width combinations per FR-105, FR-154.
 *
 * Deprecated 2x2 and 2x3 grids (FR-904) are intentionally omitted —
 * their SCAD files remain on disk but have no editor reference.
 */
export const beltClips: BeltClip[] = [
  // 38mm belt (1.5" duty) — 2-row grids
  makeBeltClip('3x2', 38),
  makeBeltClip('4x2', 38),
  // 52mm belt (2" duty) — 3-row grids
  makeBeltClip('3x3', 52),
  makeBeltClip('4x3', 52),
];
