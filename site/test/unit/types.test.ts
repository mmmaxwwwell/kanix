import { describe, it, expect } from 'vitest';
import * as v from 'valibot';
import {
  HoleSpecSchema,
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

function makeHole(overrides: Partial<Record<string, unknown>> = {}): unknown {
  return {
    name: 'bolt_1_1',
    x: 10,
    y: 20,
    z: 0,
    normal: [0, 0, 1] as [number, number, number],
    boltSize: 'M3',
    ...overrides,
  };
}

function makePlate(overrides: Partial<Record<string, unknown>> = {}): unknown {
  return {
    kind: 'plate',
    slug: 'plate-3x2-38x5.3',
    name: 'Test Plate',
    grid: '3x2',
    thickness: 5.3,
    beltWidth: 38,
    scadFile: 'scad/plate.scad',
    stlFile: 'plate.stl',
    holes: Array.from({ length: 6 }, (_, i) => makeHole({ name: `bolt_${i}` })),
    beltMountHoles: [makeHole({ name: 'belt_1' }), makeHole({ name: 'belt_2' })],
    ...overrides,
  };
}

function makeBeltClip(overrides: Partial<Record<string, unknown>> = {}): unknown {
  return {
    kind: 'belt-clip',
    slug: 'clip-3x2-38',
    name: 'Test Clip',
    grid: '3x2',
    beltWidth: 38,
    scadFile: 'scad/clip.scad',
    stlFile: 'clip.stl',
    holes: [makeHole({ name: 'bolt_1' })],
    beltMountHoles: [makeHole({ name: 'belt_1' }), makeHole({ name: 'belt_2' })],
    ...overrides,
  };
}

function makePlacement(overrides: Partial<Record<string, unknown>> = {}): unknown {
  return {
    attachmentSlug: 'carabiner-clip',
    originCell: { row: 0, col: 0 },
    rotation: 0,
    ...overrides,
  };
}

function makeModule(overrides: Partial<Record<string, unknown>> = {}): unknown {
  return {
    id: 'mod-test-0',
    name: 'Test Module',
    mount: makePlate(),
    attachments: [makePlacement()],
    ...overrides,
  };
}

function makeSingleSlot(overrides: Partial<Record<string, unknown>> = {}): unknown {
  return {
    kind: 'single',
    moduleId: 'mod-test-0',
    angleDeg: 90,
    ...overrides,
  };
}

function makeGroupSlot(overrides: Partial<Record<string, unknown>> = {}): unknown {
  return {
    kind: 'group',
    label: 'Test Group',
    candidateModuleIds: ['mod-a', 'mod-b'],
    angleDeg: 180,
    ...overrides,
  };
}

function makeBelt(overrides: Partial<Record<string, unknown>> = {}): unknown {
  return {
    slug: 'test-belt',
    name: 'Test Belt',
    width: 38,
    slots: [makeSingleSlot()],
    ...overrides,
  };
}

// -- Tests --

describe('HoleSpec schema', () => {
  it('accepts a valid HoleSpec', () => {
    expect(() => v.parse(HoleSpecSchema, makeHole())).not.toThrow();
  });

  it('rejects missing name', () => {
    const { name: _, ...rest } = makeHole() as Record<string, unknown>;
    expect(() => v.parse(HoleSpecSchema, rest)).toThrow();
  });

  it('rejects non-numeric coordinates', () => {
    expect(() => v.parse(HoleSpecSchema, makeHole({ x: 'bad' }))).toThrow();
  });
});

describe('Attachment schema', () => {
  function makeAttachment(overrides: Partial<Record<string, unknown>> = {}): unknown {
    return {
      slug: 'carabiner-clip',
      name: 'Carabiner Clip',
      description: 'A clip',
      category: 'carabiner',
      scadFile: 'scad/carabiner.scad',
      stlFile: 'carabiner.stl',
      holes: [makeHole()],
      products: [],
      ...overrides,
    };
  }

  it('accepts a valid Attachment with holes', () => {
    expect(() => v.parse(AttachmentSchema, makeAttachment())).not.toThrow();
  });

  it('rejects Attachment with 0 holes (no noModel flag)', () => {
    expect(() => v.parse(AttachmentSchema, makeAttachment({ holes: [] }))).toThrow(
      /at least 1 hole/,
    );
  });

  it('accepts Attachment with 0 holes when noModel is true', () => {
    expect(() =>
      v.parse(AttachmentSchema, makeAttachment({ holes: [], noModel: true })),
    ).not.toThrow();
  });

  it('rejects invalid category', () => {
    expect(() =>
      v.parse(AttachmentSchema, makeAttachment({ category: 'invalid' })),
    ).toThrow();
  });

  it('accepts all valid categories', () => {
    const categories = [
      'leash', 'carabiner', 'holster', 'pouch',
      'light', 'clicker', 'bag-mount', 'other',
    ];
    for (const category of categories) {
      expect(() =>
        v.parse(AttachmentSchema, makeAttachment({ category })),
      ).not.toThrow();
    }
  });
});

describe('Plate schema', () => {
  it('accepts a valid Plate', () => {
    expect(() => v.parse(PlateSchema, makePlate())).not.toThrow();
  });

  it('rejects Plate with fewer holes than grid requires (3x2 needs 6)', () => {
    expect(() =>
      v.parse(PlateSchema, makePlate({ holes: [makeHole()] })),
    ).toThrow(/grid_cols.*grid_rows/);
  });

  it('rejects Plate with fewer than 2 beltMountHoles', () => {
    expect(() =>
      v.parse(PlateSchema, makePlate({ beltMountHoles: [makeHole()] })),
    ).toThrow(/at least 2 beltMountHoles/);
  });

  it('rejects Plate with 0 beltMountHoles', () => {
    expect(() =>
      v.parse(PlateSchema, makePlate({ beltMountHoles: [] })),
    ).toThrow(/at least 2 beltMountHoles/);
  });

  it('enforces minimum holes for each grid size', () => {
    const gridTests: Array<{ grid: string; min: number }> = [
      { grid: '3x2', min: 6 },
      { grid: '4x2', min: 8 },
      { grid: '3x3', min: 9 },
      { grid: '4x3', min: 12 },
    ];

    for (const { grid, min } of gridTests) {
      // Exactly at minimum should pass
      const holes = Array.from({ length: min }, (_, i) =>
        makeHole({ name: `bolt_${i}` }),
      );
      expect(() =>
        v.parse(PlateSchema, makePlate({ grid, holes })),
      ).not.toThrow();

      // One below minimum should fail
      expect(() =>
        v.parse(PlateSchema, makePlate({ grid, holes: holes.slice(0, -1) })),
      ).toThrow();
    }
  });
});

describe('BeltClip schema', () => {
  it('accepts a valid BeltClip', () => {
    expect(() => v.parse(BeltClipSchema, makeBeltClip())).not.toThrow();
  });

  it('rejects BeltClip with fewer than 2 beltMountHoles', () => {
    expect(() =>
      v.parse(BeltClipSchema, makeBeltClip({ beltMountHoles: [makeHole()] })),
    ).toThrow(/at least 2 beltMountHoles/);
  });

  it('rejects BeltClip with 0 beltMountHoles', () => {
    expect(() =>
      v.parse(BeltClipSchema, makeBeltClip({ beltMountHoles: [] })),
    ).toThrow(/at least 2 beltMountHoles/);
  });
});

describe('Mount discriminated union', () => {
  it('accepts a Plate', () => {
    expect(() => v.parse(MountSchema, makePlate())).not.toThrow();
  });

  it('accepts a BeltClip', () => {
    expect(() => v.parse(MountSchema, makeBeltClip())).not.toThrow();
  });

  it('rejects unknown kind', () => {
    expect(() =>
      v.parse(MountSchema, { ...makePlate() as object, kind: 'unknown' }),
    ).toThrow();
  });
});

describe('AttachmentPlacement schema', () => {
  it('accepts a valid placement', () => {
    expect(() =>
      v.parse(AttachmentPlacementSchema, makePlacement()),
    ).not.toThrow();
  });

  it('accepts all valid rotations', () => {
    for (const rotation of [0, 90, 180, 270]) {
      expect(() =>
        v.parse(AttachmentPlacementSchema, makePlacement({ rotation })),
      ).not.toThrow();
    }
  });

  it('rejects invalid rotation', () => {
    expect(() =>
      v.parse(AttachmentPlacementSchema, makePlacement({ rotation: 45 })),
    ).toThrow();
  });

  it('accepts optional variantId', () => {
    expect(() =>
      v.parse(AttachmentPlacementSchema, makePlacement({ variantId: 'tiny' })),
    ).not.toThrow();
  });
});

describe('Module schema', () => {
  it('accepts a valid Module with 1 attachment', () => {
    expect(() => v.parse(ModuleSchema, makeModule())).not.toThrow();
  });

  it('accepts a Module with multiple attachments', () => {
    expect(() =>
      v.parse(ModuleSchema, makeModule({
        attachments: [makePlacement(), makePlacement({ attachmentSlug: 'leash-clip' })],
      })),
    ).not.toThrow();
  });

  it('rejects Module with 0 attachments', () => {
    expect(() =>
      v.parse(ModuleSchema, makeModule({ attachments: [] })),
    ).toThrow(/at least 1 attachment/);
  });

  it('accepts Module with BeltClip mount', () => {
    expect(() =>
      v.parse(ModuleSchema, makeModule({ mount: makeBeltClip() })),
    ).not.toThrow();
  });
});

describe('SingleSlot schema', () => {
  it('accepts angleDeg = 0', () => {
    expect(() =>
      v.parse(SingleSlotSchema, makeSingleSlot({ angleDeg: 0 })),
    ).not.toThrow();
  });

  it('accepts angleDeg = 359.9', () => {
    expect(() =>
      v.parse(SingleSlotSchema, makeSingleSlot({ angleDeg: 359.9 })),
    ).not.toThrow();
  });

  it('rejects angleDeg = 360', () => {
    expect(() =>
      v.parse(SingleSlotSchema, makeSingleSlot({ angleDeg: 360 })),
    ).toThrow(/\[0, 360\)/);
  });

  it('rejects negative angleDeg', () => {
    expect(() =>
      v.parse(SingleSlotSchema, makeSingleSlot({ angleDeg: -1 })),
    ).toThrow(/\[0, 360\)/);
  });
});

describe('GroupSlot schema', () => {
  it('accepts a valid GroupSlot with 2 candidates', () => {
    expect(() => v.parse(GroupSlotSchema, makeGroupSlot())).not.toThrow();
  });

  it('accepts a GroupSlot with 3+ candidates', () => {
    expect(() =>
      v.parse(GroupSlotSchema, makeGroupSlot({
        candidateModuleIds: ['a', 'b', 'c'],
      })),
    ).not.toThrow();
  });

  it('rejects GroupSlot with 1 candidate', () => {
    expect(() =>
      v.parse(GroupSlotSchema, makeGroupSlot({
        candidateModuleIds: ['only-one'],
      })),
    ).toThrow(/at least 2/);
  });

  it('rejects GroupSlot with 0 candidates', () => {
    expect(() =>
      v.parse(GroupSlotSchema, makeGroupSlot({
        candidateModuleIds: [],
      })),
    ).toThrow(/at least 2/);
  });

  it('rejects angleDeg >= 360', () => {
    expect(() =>
      v.parse(GroupSlotSchema, makeGroupSlot({ angleDeg: 360 })),
    ).toThrow(/\[0, 360\)/);
  });

  it('rejects negative angleDeg', () => {
    expect(() =>
      v.parse(GroupSlotSchema, makeGroupSlot({ angleDeg: -0.1 })),
    ).toThrow(/\[0, 360\)/);
  });
});

describe('Slot discriminated union', () => {
  it('accepts a SingleSlot', () => {
    expect(() => v.parse(SlotSchema, makeSingleSlot())).not.toThrow();
  });

  it('accepts a GroupSlot', () => {
    expect(() => v.parse(SlotSchema, makeGroupSlot())).not.toThrow();
  });

  it('rejects unknown kind', () => {
    expect(() =>
      v.parse(SlotSchema, { kind: 'unknown', angleDeg: 0 }),
    ).toThrow();
  });
});

describe('Belt schema', () => {
  it('accepts a valid Belt with width 38', () => {
    expect(() => v.parse(BeltSchema, makeBelt())).not.toThrow();
  });

  it('accepts a valid Belt with width 52', () => {
    expect(() => v.parse(BeltSchema, makeBelt({ width: 52 }))).not.toThrow();
  });

  it('rejects Belt with invalid width', () => {
    expect(() => v.parse(BeltSchema, makeBelt({ width: 40 }))).toThrow();
  });

  it('accepts Belt with empty slots', () => {
    expect(() => v.parse(BeltSchema, makeBelt({ slots: [] }))).not.toThrow();
  });

  it('accepts Belt with optional fields', () => {
    expect(() =>
      v.parse(BeltSchema, makeBelt({
        tagline: 'A great belt',
        description: 'Long description',
        updatedAt: '2025-01-01T00:00:00Z',
      })),
    ).not.toThrow();
  });
});

describe('ExportBundle schema', () => {
  it('accepts a valid ExportBundle with schemaVersion 1', () => {
    expect(() =>
      v.parse(ExportBundleSchema, {
        schemaVersion: 1,
        modules: [makeModule()],
        belts: [makeBelt()],
      }),
    ).not.toThrow();
  });

  it('accepts empty modules and belts arrays', () => {
    expect(() =>
      v.parse(ExportBundleSchema, {
        schemaVersion: 1,
        modules: [],
        belts: [],
      }),
    ).not.toThrow();
  });

  it('rejects unknown schemaVersion', () => {
    expect(() =>
      v.parse(ExportBundleSchema, {
        schemaVersion: 2,
        modules: [],
        belts: [],
      }),
    ).toThrow(/known version/);
  });

  it('rejects schemaVersion 0', () => {
    expect(() =>
      v.parse(ExportBundleSchema, {
        schemaVersion: 0,
        modules: [],
        belts: [],
      }),
    ).toThrow(/known version/);
  });

  it('propagates Module invariant violations', () => {
    expect(() =>
      v.parse(ExportBundleSchema, {
        schemaVersion: 1,
        modules: [makeModule({ attachments: [] })],
        belts: [],
      }),
    ).toThrow();
  });

  it('propagates Belt width violations', () => {
    expect(() =>
      v.parse(ExportBundleSchema, {
        schemaVersion: 1,
        modules: [],
        belts: [makeBelt({ width: 99 })],
      }),
    ).toThrow();
  });
});
