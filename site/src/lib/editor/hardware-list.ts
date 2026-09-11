import type { Belt, Module, Slot, HoleSpec } from './types';
import { snap } from './snap';

/** Default bolt lengths per FR-702. */
const DEFAULT_LENGTH_MM: Record<string, number> = {
  M2: 6,
  'M2.5': 8,
  M3: 8,
  M4: 10,
  M5: 12,
  M6: 14,
};

/** One row in the rolled-up hardware table. */
export interface HardwareRow {
  boltSize: string;
  lengthMm: number;
  used: number;
  unused: number;
  total: number;
}

/** Warnings emitted during hardware list generation. */
export interface HardwareWarning {
  boltSize: string;
  message: string;
}

export interface HardwareListResult {
  rows: HardwareRow[];
  warnings: HardwareWarning[];
}

/**
 * Look up the default bolt length for a bolt size.
 * Returns NaN for unknown sizes (rendered as "× ?mm" by the UI).
 */
function defaultLength(boltSize: string): number {
  return DEFAULT_LENGTH_MM[boltSize] ?? NaN;
}

/**
 * Accumulator keyed by "boltSize|lengthMm".
 */
interface Accumulator {
  [key: string]: { boltSize: string; lengthMm: number; used: number; unused: number };
}

function accKey(boltSize: string, lengthMm: number): string {
  return `${boltSize}|${lengthMm}`;
}

function addToAcc(
  acc: Accumulator,
  boltSize: string,
  lengthMm: number,
  used: number,
  unused: number,
): void {
  const key = accKey(boltSize, lengthMm);
  if (!acc[key]) {
    acc[key] = { boltSize, lengthMm, used: 0, unused: 0 };
  }
  acc[key].used += used;
  acc[key].unused += unused;
}

/**
 * Count used (aligned) and unused mount holes for a single Module,
 * returning per-boltSize tallies.
 */
function countModuleHoles(
  module: Module,
  attachmentRegistry: Map<string, { holes: HoleSpec[]; variants?: Array<{ id: string; holes: HoleSpec[] }> }>,
): Accumulator {
  const acc: Accumulator = {};
  const mount = module.mount;
  // Some modules (e.g. the heel-lead) have no mount — nothing to tally.
  if (!mount) return acc;

  // Track which mount holes are "in use" (aligned with any placement)
  const usedMountHoleNames = new Set<string>();

  for (const placement of module.attachments) {
    const att = attachmentRegistry.get(placement.attachmentSlug);
    if (!att) continue;

    const variant = placement.variantId
      ? att.variants?.find((v) => v.id === placement.variantId) ?? null
      : null;

    // Use snap to determine alignment
    const result = snap(
      // snap expects a full Attachment but only reads .holes and variant.holes
      att as Parameters<typeof snap>[0],
      variant as Parameters<typeof snap>[1],
      mount,
      placement.originCell,
      placement.rotation,
    );

    for (const h of result.holes) {
      if (h.aligned && h.mountHole) {
        usedMountHoleNames.add(h.mountHole.name);
      }
    }
  }

  // Tally mount holes as used or unused
  for (const mh of mount.holes) {
    const lengthMm = defaultLength(mh.boltSize);
    if (usedMountHoleNames.has(mh.name)) {
      addToAcc(acc, mh.boltSize, lengthMm, 1, 0);
    } else {
      addToAcc(acc, mh.boltSize, lengthMm, 0, 1);
    }
  }

  return acc;
}

/**
 * Count belt-mount bolts for a Module's mount.
 * These are always "used" (they attach the mount to the belt).
 */
function countBeltMountHoles(module: Module): Accumulator {
  const acc: Accumulator = {};
  if (!module.mount) return acc;
  for (const bh of module.mount.beltMountHoles) {
    const lengthMm = defaultLength(bh.boltSize);
    addToAcc(acc, bh.boltSize, lengthMm, 1, 0);
  }
  return acc;
}

/** Merge src accumulator into dst. */
function mergeAcc(dst: Accumulator, src: Accumulator): void {
  for (const key of Object.keys(src)) {
    if (!dst[key]) {
      dst[key] = { ...src[key] };
    } else {
      dst[key].used += src[key].used;
      dst[key].unused += src[key].unused;
    }
  }
}

/** Sum all bolts (used + unused) in an accumulator. */
function totalBolts(acc: Accumulator): number {
  let sum = 0;
  for (const key of Object.keys(acc)) {
    sum += acc[key].used + acc[key].unused;
  }
  return sum;
}

/**
 * Process a single slot, returning accumulated hardware for the module(s)
 * it references. For group slots, picks the candidate with max bolt count
 * (FR-703 worst case).
 */
function processSlot(
  slot: Slot,
  moduleMap: Map<string, Module>,
  attachmentRegistry: Map<string, { holes: HoleSpec[]; variants?: Array<{ id: string; holes: HoleSpec[] }> }>,
): Accumulator {
  if (slot.kind === 'single') {
    const mod = moduleMap.get(slot.moduleId);
    if (!mod) return {};
    const acc: Accumulator = {};
    mergeAcc(acc, countModuleHoles(mod, attachmentRegistry));
    mergeAcc(acc, countBeltMountHoles(mod));
    return acc;
  }

  // Group slot: pick candidate with max bolt count (FR-703)
  let bestAcc: Accumulator = {};
  let bestTotal = -1;

  for (const candidateId of slot.candidateModuleIds) {
    const mod = moduleMap.get(candidateId);
    if (!mod) continue;
    const candidateAcc: Accumulator = {};
    mergeAcc(candidateAcc, countModuleHoles(mod, attachmentRegistry));
    mergeAcc(candidateAcc, countBeltMountHoles(mod));
    const t = totalBolts(candidateAcc);
    if (t > bestTotal) {
      bestTotal = t;
      bestAcc = candidateAcc;
    }
  }

  return bestAcc;
}

/**
 * Compute the hardware list for a Belt.
 *
 * Per FR-702: rolled-up table of bolt sizes with used/unused/total counts.
 * Per FR-703: group slots use the worst-case (max-bolts) candidate.
 *
 * @param belt - The belt configuration
 * @param modules - All modules referenced by the belt's slots
 * @param attachmentRegistry - Registry of attachments keyed by slug
 */
export function hardwareList(
  belt: Belt,
  modules: Module[],
  attachmentRegistry: Map<string, { holes: HoleSpec[]; variants?: Array<{ id: string; holes: HoleSpec[] }> }>,
): HardwareListResult {
  const moduleMap = new Map(modules.map((m) => [m.id, m]));
  const totalAcc: Accumulator = {};
  const warnings: HardwareWarning[] = [];

  for (const slot of belt.slots) {
    const slotAcc = processSlot(slot, moduleMap, attachmentRegistry);
    mergeAcc(totalAcc, slotAcc);
  }

  // Build rows, sorted by boltSize then lengthMm
  const rows: HardwareRow[] = Object.values(totalAcc).map((entry) => ({
    boltSize: entry.boltSize,
    lengthMm: entry.lengthMm,
    used: entry.used,
    unused: entry.unused,
    total: entry.used + entry.unused,
  }));

  rows.sort((a, b) => a.boltSize.localeCompare(b.boltSize) || a.lengthMm - b.lengthMm);

  // Emit warnings for unknown bolt sizes
  for (const row of rows) {
    if (isNaN(row.lengthMm)) {
      warnings.push({
        boltSize: row.boltSize,
        message: `Unknown bolt size "${row.boltSize}" — length defaults to "× ?mm". Verify against physical hardware.`,
      });
    }
  }

  return { rows, warnings };
}
