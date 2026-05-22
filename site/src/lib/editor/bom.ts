import type { Belt, Module, Slot } from './types';
import type { Product } from '../../data/attachments';

/** One row in the BOM: a product with its quantity. */
export interface BomRow {
  /** Product display name. */
  name: string;
  /** Product URL (Amazon or other). */
  url: string;
  /** How many are needed. */
  qty: number;
  /** True if this product is required (vs optional/recommended). */
  required: boolean;
}

/**
 * A group of BOM rows under one header. For single slots the header is
 * the module name; for group slots it's the group label and all candidates'
 * products are listed as alternatives (FR-454).
 */
export interface BomSection {
  /** Section heading (module name or group label). */
  header: string;
  /** True when this section represents a "pick one of" group. */
  isGroup: boolean;
  /** BOM rows for this section. */
  rows: BomRow[];
}

export interface BomResult {
  /** Per-slot sections. */
  sections: BomSection[];
  /** Belt-level products (belt straps, etc.). */
  beltProducts: BomRow[];
}

type AttachmentRegistry = Map<
  string,
  { name: string; products: Product[]; variants?: Array<{ id: string; products?: Product[] }> }
>;

/**
 * Collect products for a single module's attachments.
 */
function collectModuleRows(
  module: Module,
  attachmentRegistry: AttachmentRegistry,
): BomRow[] {
  const acc = new Map<string, BomRow>();

  function add(product: Product): void {
    const existing = acc.get(product.url);
    if (existing) {
      existing.qty += 1;
    } else {
      acc.set(product.url, {
        name: product.name,
        url: product.url,
        qty: 1,
        required: product.required === true,
      });
    }
  }

  for (const placement of module.attachments) {
    const att = attachmentRegistry.get(placement.attachmentSlug);
    if (!att) continue;

    // Attachment-level products
    for (const p of att.products) {
      add(p);
    }

    // Variant-specific products
    if (placement.variantId && att.variants) {
      const variant = att.variants.find((v) => v.id === placement.variantId);
      if (variant?.products) {
        for (const p of variant.products) {
          add(p);
        }
      }
    }
  }

  return Array.from(acc.values());
}

/**
 * Process a single slot into a BomSection.
 */
function processSlot(
  slot: Slot,
  moduleMap: Map<string, Module>,
  attachmentRegistry: AttachmentRegistry,
): BomSection | null {
  if (slot.kind === 'single') {
    const mod = moduleMap.get(slot.moduleId);
    if (!mod) return null;
    return {
      header: mod.name,
      isGroup: false,
      rows: collectModuleRows(mod, attachmentRegistry),
    };
  }

  // Group slot: emit ALL candidates' products as alternatives (FR-454)
  const acc = new Map<string, BomRow>();
  for (const candidateId of slot.candidateModuleIds) {
    const mod = moduleMap.get(candidateId);
    if (!mod) continue;
    for (const row of collectModuleRows(mod, attachmentRegistry)) {
      const existing = acc.get(row.url);
      if (existing) {
        existing.qty = Math.max(existing.qty, row.qty);
        // If any candidate marks it required, keep it required
        if (row.required) existing.required = true;
      } else {
        acc.set(row.url, { ...row });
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
 * Compute the Amazon BOM for a Belt per FR-701, FR-454.
 *
 * Returns a section-grouped list of all third-party products needed.
 * Group slots list products for all candidates as alternatives (FR-454).
 * Belt-level products (straps) are listed separately.
 *
 * Shared between the editor and the SSG render path per FR-704.
 *
 * @param belt - The belt configuration
 * @param modules - All modules referenced by the belt's slots
 * @param attachmentRegistry - Registry of attachments keyed by slug
 */
export function bom(
  belt: Belt,
  modules: Module[],
  attachmentRegistry: AttachmentRegistry,
): BomResult {
  const moduleMap = new Map(modules.map((m) => [m.id, m]));
  const sections: BomSection[] = [];

  for (const slot of belt.slots) {
    const section = processSlot(slot, moduleMap, attachmentRegistry);
    if (section) {
      sections.push(section);
    }
  }

  // Belt-level products
  const beltProducts: BomRow[] = (belt.beltProducts ?? []).map((p) => ({
    name: p.name,
    url: p.url,
    qty: 1,
    required: p.required === true,
  }));

  return { sections, beltProducts };
}
