import type { Plate } from '../lib/editor/types';
import { loadHoles } from '../lib/build-helpers/load-holes';

function makePlate(
  grid: Plate['grid'],
  thickness: Plate['thickness'],
  beltWidth: Plate['beltWidth'],
): Plate {
  const tag = `${grid}_${beltWidth}x${thickness}`;
  const holesJsonPath = `scad/plates/kanix_plate_${tag}.holes.json`;
  const { holes, beltMountHoles } = loadHoles(holesJsonPath);

  return {
    kind: 'plate',
    slug: `plate-${grid}-${beltWidth}x${thickness}`,
    name: `Kanix Plate ${grid} (${beltWidth}mm, ${thickness}mm)`,
    grid,
    thickness,
    beltWidth,
    scadFile: `scad/plates/kanix_plate_${tag}.scad`,
    stlFile: `plates/kanix_plate_${tag}.stl`,
    holes,
    beltMountHoles,
  };
}

/**
 * Editor-supported plate registry. Six entries covering all non-deprecated
 * grid x thickness combinations per FR-104, FR-154, FR-904.
 *
 * Deprecated 2x2 and 2x3 grids (FR-904) are intentionally omitted —
 * their SCAD files remain on disk but have no editor reference.
 */
export const plates: Plate[] = [
  // 38mm belt (1.5" duty) — 2-row grids, single thickness
  makePlate('3x2', 5.3, 38),
  makePlate('4x2', 5.3, 38),
  // 52mm belt (2" duty) — 3-row grids, two thicknesses
  makePlate('3x3', 6.5, 52),
  makePlate('3x3', 12, 52),
  makePlate('4x3', 6.5, 52),
  makePlate('4x3', 12, 52),
];
