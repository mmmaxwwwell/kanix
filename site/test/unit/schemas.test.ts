import { describe, it, expect } from 'vitest';
import * as v from 'valibot';
import {
  HoleSpecSchema,
  ProductSchema,
  AttachmentVariantSchema,
  AttachmentSchema,
  PlateSchema,
  BeltClipSchema,
  MountSchema,
  AttachmentPlacementSchema,
  ModuleSchema,
  SingleSlotSchema,
  GroupSlotSchema,
  SlotSchema,
  BeltSchema,
  ExportBundleSchema,
} from '../../src/lib/editor/schemas';

// -- Fixtures --

function makeHole(overrides: Partial<{ name: string; x: number; y: number; z: number; boltSize: string }> = {}) {
  return {
    name: overrides.name ?? 'bolt_1',
    x: overrides.x ?? 0,
    y: overrides.y ?? 0,
    z: overrides.z ?? 0,
    normal: [0, 0, 1] as [number, number, number],
    boltSize: overrides.boltSize ?? 'M3',
  };
}

function makePlate(holeCount = 9, beltMountCount = 2) {
  return {
    kind: 'plate' as const,
    slug: 'plate-3x3-52x12',
    name: 'Plate 3x3',
    grid: '3x3' as const,
    thickness: 12 as const,
    beltWidth: 52 as const,
    scadFile: 'scad/plate.scad',
    stlFile: 'plate.stl',
    holes: Array.from({ length: holeCount }, (_, i) => makeHole({ name: `bolt_${i}` })),
    beltMountHoles: Array.from({ length: beltMountCount }, (_, i) => makeHole({ name: `belt_${i}` })),
  };
}

function makePlacement() {
  return {
    attachmentSlug: 'carabiner-clip',
    originCell: { row: 0, col: 0 },
    rotation: 0 as const,
  };
}

function makeModule(overrides: Record<string, unknown> = {}) {
  return {
    id: 'mod-1',
    name: 'Test Module',
    mount: makePlate(),
    attachments: [makePlacement()],
    ...overrides,
  };
}

function makeBelt(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'test-belt',
    name: 'Test Belt',
    width: 52 as const,
    slots: [{ kind: 'single' as const, moduleId: 'mod-1', angleDeg: 0 }],
    ...overrides,
  };
}

function makeExportBundle(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    modules: [makeModule()],
    belts: [makeBelt()],
    ...overrides,
  };
}

// -- Tests --

describe('schemas', () => {
  describe('HoleSpecSchema', () => {
    it('accepts a valid hole spec', () => {
      const result = v.safeParse(HoleSpecSchema, makeHole());
      expect(result.success).toBe(true);
    });

    it('rejects a name longer than 1KB', () => {
      const result = v.safeParse(HoleSpecSchema, makeHole({ name: 'x'.repeat(1025) }));
      expect(result.success).toBe(false);
    });
  });

  describe('ProductSchema', () => {
    it('accepts a valid product', () => {
      const result = v.safeParse(ProductSchema, { name: 'Widget', url: 'https://example.com' });
      expect(result.success).toBe(true);
    });

    it('rejects an oversized url', () => {
      const result = v.safeParse(ProductSchema, { name: 'Widget', url: 'x'.repeat(1025) });
      expect(result.success).toBe(false);
    });
  });

  describe('AttachmentSchema', () => {
    const validAttachment = {
      slug: 'carabiner-clip',
      name: 'Carabiner Clip',
      description: 'A clip',
      category: 'carabiner' as const,
      scadFile: 'scad/carabiner.scad',
      stlFile: 'carabiner.stl',
      holes: [makeHole()],
      products: [],
    };

    it('accepts a valid attachment', () => {
      const result = v.safeParse(AttachmentSchema, validAttachment);
      expect(result.success).toBe(true);
    });

    it('rejects attachment with no holes (unless noModel)', () => {
      const result = v.safeParse(AttachmentSchema, { ...validAttachment, holes: [] });
      expect(result.success).toBe(false);
    });

    it('accepts attachment with no holes when noModel is true', () => {
      const result = v.safeParse(AttachmentSchema, { ...validAttachment, holes: [], noModel: true });
      expect(result.success).toBe(true);
    });

    it('rejects oversized description string', () => {
      const result = v.safeParse(AttachmentSchema, {
        ...validAttachment,
        description: 'x'.repeat(1025),
      });
      expect(result.success).toBe(false);
    });
  });

  describe('PlateSchema', () => {
    it('accepts a valid plate', () => {
      const result = v.safeParse(PlateSchema, makePlate());
      expect(result.success).toBe(true);
    });

    it('rejects plate with insufficient holes for grid', () => {
      const result = v.safeParse(PlateSchema, makePlate(8)); // 3x3 needs 9
      expect(result.success).toBe(false);
    });

    it('rejects plate with fewer than 2 belt mount holes', () => {
      const result = v.safeParse(PlateSchema, makePlate(9, 1));
      expect(result.success).toBe(false);
    });
  });

  describe('BeltClipSchema', () => {
    it('accepts a valid belt clip', () => {
      const clip = {
        kind: 'belt-clip' as const,
        slug: 'clip-3x2-38',
        name: 'Belt Clip 3x2',
        grid: '3x2' as const,
        beltWidth: 38 as const,
        scadFile: 'scad/clip.scad',
        stlFile: 'clip.stl',
        holes: Array.from({ length: 6 }, (_, i) => makeHole({ name: `bolt_${i}` })),
        beltMountHoles: [makeHole({ name: 'belt_1' }), makeHole({ name: 'belt_2' })],
      };
      const result = v.safeParse(BeltClipSchema, clip);
      expect(result.success).toBe(true);
    });
  });

  describe('ModuleSchema', () => {
    it('accepts a valid module', () => {
      const result = v.safeParse(ModuleSchema, makeModule());
      expect(result.success).toBe(true);
    });

    it('rejects module with no attachments', () => {
      const result = v.safeParse(ModuleSchema, makeModule({ attachments: [] }));
      expect(result.success).toBe(false);
    });

    it('rejects module with oversized name', () => {
      const result = v.safeParse(ModuleSchema, makeModule({ name: 'x'.repeat(1025) }));
      expect(result.success).toBe(false);
    });
  });

  describe('SlotSchema', () => {
    it('accepts a valid single slot', () => {
      const result = v.safeParse(SingleSlotSchema, { kind: 'single', moduleId: 'mod-1', angleDeg: 90 });
      expect(result.success).toBe(true);
    });

    it('rejects single slot with angleDeg >= 360', () => {
      const result = v.safeParse(SingleSlotSchema, { kind: 'single', moduleId: 'mod-1', angleDeg: 360 });
      expect(result.success).toBe(false);
    });

    it('accepts a valid group slot', () => {
      const result = v.safeParse(GroupSlotSchema, {
        kind: 'group',
        label: 'Holster Group',
        candidateModuleIds: ['mod-1', 'mod-2'],
        angleDeg: 180,
      });
      expect(result.success).toBe(true);
    });

    it('rejects group slot with fewer than 2 candidates', () => {
      const result = v.safeParse(GroupSlotSchema, {
        kind: 'group',
        label: 'Holster Group',
        candidateModuleIds: ['mod-1'],
        angleDeg: 0,
      });
      expect(result.success).toBe(false);
    });
  });

  describe('BeltSchema', () => {
    it('accepts a valid belt', () => {
      const result = v.safeParse(BeltSchema, makeBelt());
      expect(result.success).toBe(true);
    });

    it('rejects belt with oversized slug', () => {
      const result = v.safeParse(BeltSchema, makeBelt({ slug: 'x'.repeat(1025) }));
      expect(result.success).toBe(false);
    });
  });

  describe('ExportBundleSchema', () => {
    it('accepts a valid export bundle', () => {
      const result = v.safeParse(ExportBundleSchema, makeExportBundle());
      expect(result.success).toBe(true);
    });

    it('rejects bundle with unknown schemaVersion', () => {
      const result = v.safeParse(ExportBundleSchema, makeExportBundle({ schemaVersion: 99 }));
      expect(result.success).toBe(false);
    });

    it('rejects bundle with oversized string fields', () => {
      const longName = 'x'.repeat(1025);
      const result = v.safeParse(ExportBundleSchema, makeExportBundle({
        modules: [makeModule({ name: longName })],
      }));
      expect(result.success).toBe(false);
    });

    it('rejects bundle exceeding 256KB after decompression', () => {
      // Create a bundle with many modules to exceed 256KB
      const bigModules = Array.from({ length: 200 }, (_, i) => makeModule({
        id: `mod-${i}`,
        name: 'A'.repeat(1024),
      }));
      const result = v.safeParse(ExportBundleSchema, makeExportBundle({ modules: bigModules }));
      expect(result.success).toBe(false);
      if (!result.success) {
        const sizeIssue = result.issues.find((iss) => iss.message.includes('256KB'));
        expect(sizeIssue).toBeDefined();
      }
    });

    it('accepts bundle just under 256KB', () => {
      // A normal-sized bundle should be well under 256KB
      const result = v.safeParse(ExportBundleSchema, makeExportBundle());
      expect(result.success).toBe(true);
    });
  });
});
