/**
 * Save-flow validation orchestrator (FR-252, FR-253, FR-282).
 *
 * A Module is valid for save iff:
 * 1. Every AttachmentPlacement passes snap validation (FR-250: ≥2 aligned bolts)
 * 2. No two AttachmentPlacements collide (FR-280: 3D mesh-vs-mesh check)
 *
 * When the collision lib is not yet loaded, the caller can choose:
 * (a) wait for it to load (default per FR-282), or
 * (b) skip validation and mark the Module `validatedCollisions: false`.
 */

import type { Module, Attachment, AttachmentVariant } from './types';
import { snap, type SnapResult } from './snap';
import {
  validateCollisions as runCollisionCheck,
  type MeshSpec,
  type CollisionResult,
} from '../collision/lazy-loader';

// ---------------------------------------------------------------------------
// Public result types
// ---------------------------------------------------------------------------

export interface SnapError {
  placementIndex: number;
  attachmentSlug: string;
  alignedCount: number;
  totalCount: number;
}

export interface CollisionError {
  a: string; // e.g. "placement 0 (carabiner-clip)"
  b: string; // e.g. "placement 1 (flashlight-holster)"
}

export interface SaveValidationResult {
  valid: boolean;
  snapErrors: SnapError[];
  collisionErrors: CollisionError[];
  /** True when collision check ran; false when skipped (FR-282 b). */
  collisionsChecked: boolean;
}

// ---------------------------------------------------------------------------
// Attachment registry lookup (injected to avoid circular imports)
// ---------------------------------------------------------------------------

export type AttachmentLookup = (slug: string) => Attachment | undefined;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resolveVariant(
  att: Attachment,
  variantId?: string,
): AttachmentVariant | null {
  if (!variantId || !att.variants) return null;
  return att.variants.find((v) => v.id === variantId) ?? null;
}

function buildMeshSpec(
  att: Attachment,
  variant: AttachmentVariant | null,
  module: Module,
  placementIndex: number,
): MeshSpec {
  const placement = module.attachments[placementIndex];
  const stlFile = variant ? variant.stlFile : att.stlFile;
  const stlUrl = `/models/${stlFile}`;

  // Compute world position from mount holes (originCell → mount hole position).
  // Mountless modules (e.g. the heel-lead) resolve to the origin — nothing to
  // collide with, and buildMeshSpec is a best-effort projection anyway.
  const holeName = `bolt_${placement.originCell.col + 1}_${placement.originCell.row + 1}`;
  const mountHole = module.mount
    ? module.mount.holes.find((h) => h.name === holeName)
    : undefined;
  const tx = mountHole?.x ?? 0;
  const ty = mountHole?.y ?? 0;
  const tz = mountHole?.z ?? 0;

  // Rotation about Z in radians
  const rz = (placement.rotation * Math.PI) / 180;

  return {
    id: `${module.id}-p${placementIndex}`,
    stlUrl,
    transform: {
      translation: [tx, ty, tz],
      rotation: [0, 0, rz],
    },
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Validate a Module's snap rules only (synchronous).
 * Returns snap errors for any invalid placements.
 */
export function validateSnap(
  module: Module,
  lookup: AttachmentLookup,
): SnapError[] {
  const errors: SnapError[] = [];

  // Mountless modules have no snap surface — nothing to validate.
  if (!module.mount) return errors;

  for (let i = 0; i < module.attachments.length; i++) {
    const placement = module.attachments[i];
    const att = lookup(placement.attachmentSlug);
    if (!att) continue; // unknown attachment — skip (will be caught elsewhere)

    const variant = resolveVariant(att, placement.variantId);
    const result: SnapResult = snap(
      att,
      variant,
      module.mount,
      placement.originCell,
      placement.rotation,
    );

    if (!result.valid) {
      errors.push({
        placementIndex: i,
        attachmentSlug: placement.attachmentSlug,
        alignedCount: result.alignedCount,
        totalCount: result.totalCount,
      });
    }
  }

  return errors;
}

/**
 * Run full validation (snap + collision) for a Module.
 *
 * @param module          The Module to validate.
 * @param lookup          Resolves attachmentSlug → Attachment.
 * @param skipCollisions  If true, skip collision check (FR-282 b).
 * @returns Validation result with per-error details.
 */
export async function validateModuleForSave(
  module: Module,
  lookup: AttachmentLookup,
  skipCollisions = false,
): Promise<SaveValidationResult> {
  // 1. Snap validation (synchronous)
  const snapErrors = validateSnap(module, lookup);

  // 2. Collision validation (async — lazy-loaded worker)
  let collisionErrors: CollisionError[] = [];
  let collisionsChecked = false;

  if (!skipCollisions && module.attachments.length >= 2) {
    // Build MeshSpec pairs for all attachment combinations
    const specs: Array<{ index: number; spec: MeshSpec; slug: string }> = [];

    for (let i = 0; i < module.attachments.length; i++) {
      const placement = module.attachments[i];
      const att = lookup(placement.attachmentSlug);
      if (!att) continue;

      const variant = resolveVariant(att, placement.variantId);
      specs.push({
        index: i,
        spec: buildMeshSpec(att, variant, module, i),
        slug: placement.attachmentSlug,
      });
    }

    // Generate all unique pairs
    const pairs: Array<{ a: MeshSpec; b: MeshSpec }> = [];
    const pairMeta: Array<{ ai: number; bi: number; aSlug: string; bSlug: string }> = [];
    for (let i = 0; i < specs.length; i++) {
      for (let j = i + 1; j < specs.length; j++) {
        pairs.push({ a: specs[i].spec, b: specs[j].spec });
        pairMeta.push({
          ai: specs[i].index,
          bi: specs[j].index,
          aSlug: specs[i].slug,
          bSlug: specs[j].slug,
        });
      }
    }

    if (pairs.length > 0) {
      const result: CollisionResult = await runCollisionCheck(pairs);
      collisionsChecked = true;

      for (const col of result.collisions) {
        // Find the pair metadata matching this collision
        const meta = pairMeta.find(
          (m) =>
            (specs[m.ai]?.spec.id === col.a && specs[m.bi]?.spec.id === col.b) ||
            (specs[m.ai]?.spec.id === col.b && specs[m.bi]?.spec.id === col.a),
        );
        if (meta) {
          collisionErrors.push({
            a: `placement ${meta.ai} (${meta.aSlug})`,
            b: `placement ${meta.bi} (${meta.bSlug})`,
          });
        }
      }
    } else {
      // 0 or 1 resolvable placements — no pairs to check
      collisionsChecked = true;
    }
  }

  const valid = snapErrors.length === 0 && collisionErrors.length === 0;

  return {
    valid,
    snapErrors,
    collisionErrors,
    collisionsChecked,
  };
}

/**
 * Build a human-readable error message from validation results (FR-253).
 */
export function formatValidationErrors(result: SaveValidationResult): string {
  const lines: string[] = [];

  for (const err of result.snapErrors) {
    lines.push(
      `Placement ${err.placementIndex} (${err.attachmentSlug}): only ${err.alignedCount}/${err.totalCount} bolts aligned (need ≥2)`,
    );
  }

  for (const err of result.collisionErrors) {
    lines.push(`Collision between ${err.a} and ${err.b}`);
  }

  return lines.join('\n');
}
