import type { Belt, Module, Slot } from './types';

/** One row in the print list: an STL file with its quantity. */
export interface PrintRow {
  /** STL filename relative to site/public/models/. */
  stlFile: string;
  /** Display name of the part. */
  name: string;
  /** How many copies to print. */
  qty: number;
}

/**
 * A group of print rows under one header. For single slots the header is
 * the module name; for group slots it's the group label and all candidates
 * are listed (FR-453).
 */
export interface PrintSection {
  /** Section heading (module name or group label). */
  header: string;
  /** True when this section represents a "pick one of" group. */
  isGroup: boolean;
  /** Print rows for this section. */
  rows: PrintRow[];
}

export interface PrintListResult {
  sections: PrintSection[];
}

type AttachmentRegistry = Map<
  string,
  { name: string; stlFile: string; variants?: Array<{ id: string; stlFile: string }> }
>;

/**
 * Collect STL files for a single module: mount STL + each attachment body STL.
 */
function collectModuleRows(
  module: Module,
  attachmentRegistry: AttachmentRegistry,
): PrintRow[] {
  const acc = new Map<string, PrintRow>();

  function add(stlFile: string, name: string): void {
    const existing = acc.get(stlFile);
    if (existing) {
      existing.qty += 1;
    } else {
      acc.set(stlFile, { stlFile, name, qty: 1 });
    }
  }

  // Mount STL (mountless modules like the heel-lead print no plate)
  if (module.mount) {
    add(module.mount.stlFile, module.mount.name);
  }

  // Attachment body STLs
  for (const placement of module.attachments) {
    const att = attachmentRegistry.get(placement.attachmentSlug);
    if (!att) continue;

    if (placement.variantId && att.variants) {
      const variant = att.variants.find((v) => v.id === placement.variantId);
      if (variant) {
        add(variant.stlFile, `${att.name} (${placement.variantId})`);
      } else {
        add(att.stlFile, att.name);
      }
    } else {
      add(att.stlFile, att.name);
    }
  }

  return Array.from(acc.values());
}

/**
 * Process a single slot into a PrintSection.
 */
function processSlot(
  slot: Slot,
  moduleMap: Map<string, Module>,
  attachmentRegistry: AttachmentRegistry,
): PrintSection | null {
  if (slot.kind === 'single') {
    const mod = moduleMap.get(slot.moduleId);
    if (!mod) return null;
    return {
      header: mod.name,
      isGroup: false,
      rows: collectModuleRows(mod, attachmentRegistry),
    };
  }

  // Group slot: emit ALL candidates under one header (FR-453)
  const acc = new Map<string, PrintRow>();
  for (const candidateId of slot.candidateModuleIds) {
    const mod = moduleMap.get(candidateId);
    if (!mod) continue;
    for (const row of collectModuleRows(mod, attachmentRegistry)) {
      const existing = acc.get(row.stlFile);
      if (existing) {
        existing.qty = Math.max(existing.qty, row.qty);
      } else {
        acc.set(row.stlFile, { ...row });
      }
    }
  }

  return {
    header: slot.label,
    isGroup: true,
    rows: Array.from(acc.values()),
  };
}

/**
 * Compute the Print List for a Belt per FR-700, FR-453.
 *
 * Returns a section-grouped list of all STL files needed to physically
 * build the belt. Group slots list all candidates under one header (FR-453).
 *
 * Shared between the editor and the SSG render path per FR-704.
 *
 * @param belt - The belt configuration
 * @param modules - All modules referenced by the belt's slots
 * @param attachmentRegistry - Registry of attachments keyed by slug
 */
export function printList(
  belt: Belt,
  modules: Module[],
  attachmentRegistry: AttachmentRegistry,
): PrintListResult {
  const moduleMap = new Map(modules.map((m) => [m.id, m]));
  const sections: PrintSection[] = [];

  for (const slot of belt.slots) {
    const section = processSlot(slot, moduleMap, attachmentRegistry);
    if (section) {
      sections.push(section);
    }
  }

  return { sections };
}
