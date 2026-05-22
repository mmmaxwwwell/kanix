import type { Attachment, AttachmentVariant, Mount, HoleSpec } from './types';

/** Tolerance in mm for bolt alignment (FR-250). */
const TOLERANCE_MM = 0.5;

/** Result of a single attachment hole's alignment check. */
export interface HoleAlignment {
  /** The attachment hole being checked. */
  hole: HoleSpec;
  /** World X position on the mount (mm) after rotation + translation. */
  worldX: number;
  /** World Y position on the mount (mm) after rotation + translation. */
  worldY: number;
  /** True if this hole is within ±0.5mm of a mount hole. */
  aligned: boolean;
  /** The matching mount hole, if aligned. */
  mountHole?: HoleSpec;
}

/** Result of snap validation for one AttachmentPlacement. */
export interface SnapResult {
  /** True iff alignedCount >= 2 (FR-250). */
  valid: boolean;
  /** Number of attachment holes aligned with mount holes. */
  alignedCount: number;
  /** Total number of attachment holes. */
  totalCount: number;
  /** Per-hole alignment details. */
  holes: HoleAlignment[];
}

/**
 * Find the mount hole at a given grid cell. Mount holes are named
 * `bolt_<col+1>_<row+1>` (1-indexed) per the data model convention.
 */
function findMountHoleAtCell(
  mount: Mount,
  cell: { row: number; col: number },
): HoleSpec | undefined {
  const name = `bolt_${cell.col + 1}_${cell.row + 1}`;
  return mount.holes.find((h) => h.name === name);
}

/**
 * Rotate a 2D offset (dx, dy) by the given angle (degrees, CCW).
 * Only supports cardinal rotations: 0, 90, 180, 270.
 */
function rotateOffset(
  dx: number,
  dy: number,
  rotation: 0 | 90 | 180 | 270,
): { dx: number; dy: number } {
  switch (rotation) {
    case 0:
      return { dx, dy };
    case 90:
      return { dx: -dy, dy: dx };
    case 180:
      return { dx: -dx, dy: -dy };
    case 270:
      return { dx: dy, dy: -dx };
  }
}

/**
 * Compute snap alignment for an attachment placed on a mount.
 *
 * Per FR-250: an AttachmentPlacement is valid iff, after applying its
 * rotation, at least 2 of the Attachment's bolt holes coincide with
 * Mount bolt holes within ±0.5mm tolerance on the X and Y axes.
 *
 * @param attachment - The attachment being placed
 * @param variant - The active variant (null if no variant)
 * @param mount - The mount (Plate or BeltClip) being placed on
 * @param originCell - Grid cell where the anchor hole sits (0-indexed)
 * @param rotation - Cardinal rotation in degrees (CCW about anchor)
 */
export function snap(
  attachment: Attachment,
  variant: AttachmentVariant | null,
  mount: Mount,
  originCell: { row: number; col: number },
  rotation: 0 | 90 | 180 | 270,
): SnapResult {
  // Use variant holes if a variant is provided, otherwise attachment holes
  const holes = variant ? variant.holes : attachment.holes;

  // The anchor hole is holes[0] per FR-107
  const anchor = holes[0];

  // Find the mount hole at the origin cell to get the anchor's world position
  const mountOrigin = findMountHoleAtCell(mount, originCell);
  if (!mountOrigin) {
    // No mount hole at this cell — all holes unaligned
    return {
      valid: false,
      alignedCount: 0,
      totalCount: holes.length,
      holes: holes.map((h) => ({
        hole: h,
        worldX: NaN,
        worldY: NaN,
        aligned: false,
      })),
    };
  }

  const originX = mountOrigin.x;
  const originY = mountOrigin.y;

  // For each attachment hole, compute world position and check alignment
  const results: HoleAlignment[] = holes.map((h) => {
    // Offset from anchor in attachment-local frame
    const localDx = h.x - anchor.x;
    const localDy = h.y - anchor.y;

    // Apply rotation about the anchor
    const rotated = rotateOffset(localDx, localDy, rotation);

    // World position on the mount
    const worldX = originX + rotated.dx;
    const worldY = originY + rotated.dy;

    // Find the closest mount hole within tolerance
    let matchedHole: HoleSpec | undefined;
    for (const mh of mount.holes) {
      if (
        Math.abs(worldX - mh.x) <= TOLERANCE_MM &&
        Math.abs(worldY - mh.y) <= TOLERANCE_MM
      ) {
        matchedHole = mh;
        break;
      }
    }

    return {
      hole: h,
      worldX,
      worldY,
      aligned: matchedHole !== undefined,
      mountHole: matchedHole,
    };
  });

  const alignedCount = results.filter((r) => r.aligned).length;

  return {
    valid: alignedCount >= 2,
    alignedCount,
    totalCount: holes.length,
    holes: results,
  };
}
