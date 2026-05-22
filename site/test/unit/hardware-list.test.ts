import { describe, it, expect } from 'vitest';
import { hardwareList } from '../../src/lib/editor/hardware-list';
import type {
  Attachment,
  Belt,
  Module,
  Plate,
  HoleSpec,
} from '../../src/lib/editor/types';

// -- Helpers --

function hole(name: string, x: number, y: number, boltSize = 'M3'): HoleSpec {
  return { name, x, y, z: 0, normal: [0, 0, 1], boltSize };
}

/** 3x2 plate with M3 holes on a 10mm grid + 2 M3 belt-mount holes. */
function makePlate3x2(): Plate {
  const holes: HoleSpec[] = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      holes.push(hole(`bolt_${col + 1}_${row + 1}`, col * 10, row * 10));
    }
  }
  return {
    kind: 'plate',
    slug: 'plate-3x2-test',
    name: 'Test Plate 3x2',
    grid: '3x2',
    thickness: 5.3,
    beltWidth: 38,
    scadFile: 'scad/test.scad',
    stlFile: 'test.stl',
    holes,
    beltMountHoles: [
      hole('belt_1', 5, -5),
      hole('belt_2', 15, -5),
    ],
  };
}

/** Simple 2-hole attachment that aligns with columns 0,1 row 0. */
function makeAttachment2Bolt(): Attachment {
  return {
    slug: 'att-2bolt',
    name: 'Test 2-Bolt',
    description: 'test',
    category: 'other',
    scadFile: 'scad/test.scad',
    stlFile: 'test.stl',
    holes: [
      hole('bolt_1', 0, 0),
      hole('bolt_2', 10, 0),
    ],
    products: [],
  };
}

/** 3-hole attachment aligning with columns 0,1,2 row 0. */
function makeAttachment3Bolt(): Attachment {
  return {
    slug: 'att-3bolt',
    name: 'Test 3-Bolt',
    description: 'test',
    category: 'other',
    scadFile: 'scad/test.scad',
    stlFile: 'test.stl',
    holes: [
      hole('bolt_1', 0, 0),
      hole('bolt_2', 10, 0),
      hole('bolt_3', 20, 0),
    ],
    products: [],
  };
}

function makeRegistry(
  attachments: Attachment[],
): Map<string, Attachment> {
  return new Map(attachments.map((a) => [a.slug, a]));
}

describe('hardwareList', () => {
  it('counts used and unused mount holes for a single-slot belt', () => {
    const plate = makePlate3x2();
    const att = makeAttachment2Bolt();
    const mod: Module = {
      id: 'mod-1',
      name: 'Test Module',
      mount: plate,
      attachments: [
        { attachmentSlug: 'att-2bolt', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'mod-1', angleDeg: 0 }],
    };

    const result = hardwareList(belt, [mod], makeRegistry([att]));

    // 6 mount holes (3x2): 2 used, 4 unused
    // 2 belt-mount holes: 2 used
    // Total M3: used=4, unused=4, total=8
    const m3Row = result.rows.find((r) => r.boltSize === 'M3');
    expect(m3Row).toBeDefined();
    expect(m3Row!.used).toBe(4); // 2 aligned mount + 2 belt-mount
    expect(m3Row!.unused).toBe(4); // 4 unaligned mount holes
    expect(m3Row!.total).toBe(8);
    expect(m3Row!.lengthMm).toBe(8); // M3 default
  });

  it('rolls up correctly with a 3-bolt attachment', () => {
    const plate = makePlate3x2();
    const att = makeAttachment3Bolt();
    const mod: Module = {
      id: 'mod-1',
      name: 'Test Module',
      mount: plate,
      attachments: [
        { attachmentSlug: 'att-3bolt', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'mod-1', angleDeg: 0 }],
    };

    const result = hardwareList(belt, [mod], makeRegistry([att]));

    const m3Row = result.rows.find((r) => r.boltSize === 'M3');
    expect(m3Row).toBeDefined();
    // 3 aligned mount holes + 2 belt-mount = 5 used
    // 3 unaligned mount holes = 3 unused
    expect(m3Row!.used).toBe(5);
    expect(m3Row!.unused).toBe(3);
    expect(m3Row!.total).toBe(8);
  });

  it('handles multiple slots on a belt', () => {
    const plate1 = makePlate3x2();
    const plate2 = { ...makePlate3x2(), slug: 'plate-3x2-test-2' };
    const att = makeAttachment2Bolt();
    const mod1: Module = {
      id: 'mod-1',
      name: 'Module 1',
      mount: plate1,
      attachments: [
        { attachmentSlug: 'att-2bolt', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const mod2: Module = {
      id: 'mod-2',
      name: 'Module 2',
      mount: plate2,
      attachments: [
        { attachmentSlug: 'att-2bolt', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [
        { kind: 'single', moduleId: 'mod-1', angleDeg: 0 },
        { kind: 'single', moduleId: 'mod-2', angleDeg: 180 },
      ],
    };

    const result = hardwareList(belt, [mod1, mod2], makeRegistry([att]));

    const m3Row = result.rows.find((r) => r.boltSize === 'M3');
    expect(m3Row).toBeDefined();
    // Each module: 2 used mount + 4 unused mount + 2 belt-mount used
    // Total: used = (2+2)*2 = 8, unused = 4*2 = 8
    expect(m3Row!.used).toBe(8);
    expect(m3Row!.unused).toBe(8);
    expect(m3Row!.total).toBe(16);
  });

  it('group slot uses worst-case (max-bolts) candidate per FR-703', () => {
    const plate = makePlate3x2();
    const att2 = makeAttachment2Bolt();
    const att3 = makeAttachment3Bolt();

    const mod2bolt: Module = {
      id: 'mod-2bolt',
      name: 'Module 2-Bolt',
      mount: { ...plate },
      attachments: [
        { attachmentSlug: 'att-2bolt', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const mod3bolt: Module = {
      id: 'mod-3bolt',
      name: 'Module 3-Bolt',
      mount: { ...plate },
      attachments: [
        { attachmentSlug: 'att-3bolt', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };

    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [
        {
          kind: 'group',
          label: 'Pick One',
          candidateModuleIds: ['mod-2bolt', 'mod-3bolt'],
          angleDeg: 0,
        },
      ],
    };

    const result = hardwareList(
      belt,
      [mod2bolt, mod3bolt],
      makeRegistry([att2, att3]),
    );

    // Both modules have same total bolts (6 mount + 2 belt = 8),
    // but mod-3bolt has more used bolts. FR-703 says max total.
    // mod-2bolt: 2 used + 4 unused + 2 belt = 8 total
    // mod-3bolt: 3 used + 3 unused + 2 belt = 8 total
    // Same total — either is valid; the impl picks whichever has more total.
    // Since they're equal, it picks the first one with highest total.
    const m3Row = result.rows.find((r) => r.boltSize === 'M3');
    expect(m3Row).toBeDefined();
    expect(m3Row!.total).toBe(8);
  });

  it('group slot picks candidate with more total bolts', () => {
    // Create a 4x3 plate (12 mount holes + 2 belt) vs 3x2 plate (6 mount + 2 belt)
    const bigPlate: Plate = {
      kind: 'plate',
      slug: 'plate-4x3-test',
      name: 'Test Plate 4x3',
      grid: '4x3',
      thickness: 6.5,
      beltWidth: 52,
      scadFile: 'scad/test.scad',
      stlFile: 'test.stl',
      holes: (() => {
        const h: HoleSpec[] = [];
        for (let row = 0; row < 3; row++)
          for (let col = 0; col < 4; col++)
            h.push(hole(`bolt_${col + 1}_${row + 1}`, col * 10, row * 10));
        return h;
      })(),
      beltMountHoles: [hole('belt_1', 5, -5), hole('belt_2', 15, -5)],
    };

    const smallPlate = makePlate3x2();
    const att = makeAttachment2Bolt();

    const bigMod: Module = {
      id: 'mod-big',
      name: 'Big Module',
      mount: bigPlate,
      attachments: [
        { attachmentSlug: 'att-2bolt', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const smallMod: Module = {
      id: 'mod-small',
      name: 'Small Module',
      mount: smallPlate,
      attachments: [
        { attachmentSlug: 'att-2bolt', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };

    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 52,
      slots: [
        {
          kind: 'group',
          label: 'Pick One',
          candidateModuleIds: ['mod-small', 'mod-big'],
          angleDeg: 0,
        },
      ],
    };

    const result = hardwareList(
      belt,
      [bigMod, smallMod],
      makeRegistry([att]),
    );

    // big: 12 mount + 2 belt = 14 total; small: 6 mount + 2 belt = 8 total
    // FR-703: pick max = big = 14
    const m3Row = result.rows.find((r) => r.boltSize === 'M3');
    expect(m3Row).toBeDefined();
    expect(m3Row!.total).toBe(14);
    expect(m3Row!.used).toBe(4); // 2 aligned mount + 2 belt
    expect(m3Row!.unused).toBe(10); // 10 unaligned mount holes
  });

  it('handles mixed bolt sizes', () => {
    const plate: Plate = {
      kind: 'plate',
      slug: 'plate-mixed',
      name: 'Mixed Plate',
      grid: '3x2',
      thickness: 5.3,
      beltWidth: 38,
      scadFile: 'scad/test.scad',
      stlFile: 'test.stl',
      holes: [
        hole('bolt_1_1', 0, 0, 'M3'),
        hole('bolt_2_1', 10, 0, 'M3'),
        hole('bolt_3_1', 20, 0, 'M5'),
        hole('bolt_1_2', 0, 10, 'M5'),
        hole('bolt_2_2', 10, 10, 'M5'),
        hole('bolt_3_2', 20, 10, 'M5'),
      ],
      beltMountHoles: [hole('belt_1', 5, -5, 'M4')],
    };

    const att: Attachment = {
      slug: 'att-mixed',
      name: 'Mixed Att',
      description: 'test',
      category: 'other',
      scadFile: 'scad/test.scad',
      stlFile: 'test.stl',
      holes: [
        hole('bolt_1', 0, 0, 'M3'),
        hole('bolt_2', 10, 0, 'M3'),
      ],
      products: [],
    };

    const mod: Module = {
      id: 'mod-mixed',
      name: 'Mixed Module',
      mount: plate,
      attachments: [
        { attachmentSlug: 'att-mixed', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'mod-mixed', angleDeg: 0 }],
    };

    const result = hardwareList(belt, [mod], makeRegistry([att]));

    // M3: 2 used (aligned), 0 unused → total 2
    const m3 = result.rows.find((r) => r.boltSize === 'M3');
    expect(m3).toBeDefined();
    expect(m3!.used).toBe(2);
    expect(m3!.unused).toBe(0);
    expect(m3!.total).toBe(2);
    expect(m3!.lengthMm).toBe(8);

    // M4: 1 used (belt-mount), 0 unused → total 1
    const m4 = result.rows.find((r) => r.boltSize === 'M4');
    expect(m4).toBeDefined();
    expect(m4!.used).toBe(1);
    expect(m4!.unused).toBe(0);
    expect(m4!.total).toBe(1);
    expect(m4!.lengthMm).toBe(10);

    // M5: 0 used, 4 unused → total 4
    const m5 = result.rows.find((r) => r.boltSize === 'M5');
    expect(m5).toBeDefined();
    expect(m5!.used).toBe(0);
    expect(m5!.unused).toBe(4);
    expect(m5!.total).toBe(4);
    expect(m5!.lengthMm).toBe(12);
  });

  it('emits warning for unknown bolt sizes', () => {
    const plate: Plate = {
      kind: 'plate',
      slug: 'plate-unknown',
      name: 'Unknown Plate',
      grid: '3x2',
      thickness: 5.3,
      beltWidth: 38,
      scadFile: 'scad/test.scad',
      stlFile: 'test.stl',
      holes: [
        hole('bolt_1_1', 0, 0, 'M7'),
        hole('bolt_2_1', 10, 0, 'M7'),
      ],
      beltMountHoles: [],
    };

    const att: Attachment = {
      slug: 'att-unknown',
      name: 'Unknown Att',
      description: 'test',
      category: 'other',
      scadFile: 'scad/test.scad',
      stlFile: 'test.stl',
      holes: [
        hole('bolt_1', 0, 0, 'M7'),
        hole('bolt_2', 10, 0, 'M7'),
      ],
      products: [],
    };

    const mod: Module = {
      id: 'mod-unknown',
      name: 'Unknown Module',
      mount: plate,
      attachments: [
        { attachmentSlug: 'att-unknown', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'mod-unknown', angleDeg: 0 }],
    };

    const result = hardwareList(belt, [mod], makeRegistry([att]));

    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].boltSize).toBe('M7');
    expect(result.warnings[0].message).toContain('× ?mm');

    const m7 = result.rows.find((r) => r.boltSize === 'M7');
    expect(m7).toBeDefined();
    expect(m7!.lengthMm).toBeNaN();
  });

  it('returns empty rows for a belt with no slots', () => {
    const belt: Belt = {
      slug: 'empty-belt',
      name: 'Empty Belt',
      width: 38,
      slots: [],
    };

    const result = hardwareList(belt, [], new Map());

    expect(result.rows).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('handles a module with no attachments (all mount holes unused)', () => {
    const plate = makePlate3x2();
    const mod: Module = {
      id: 'mod-empty',
      name: 'Empty Module',
      mount: plate,
      attachments: [],
    };
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'mod-empty', angleDeg: 0 }],
    };

    const result = hardwareList(belt, [mod], new Map());

    const m3Row = result.rows.find((r) => r.boltSize === 'M3');
    expect(m3Row).toBeDefined();
    // 6 mount holes unused + 2 belt-mount used
    expect(m3Row!.used).toBe(2); // belt-mount only
    expect(m3Row!.unused).toBe(6); // all mount holes
    expect(m3Row!.total).toBe(8);
  });

  it('bolt length defaults match FR-702 table', () => {
    // Verify each default: M2→6, M2.5→8, M3→8, M4→10, M5→12, M6→14
    const sizes: Array<[string, number]> = [
      ['M2', 6],
      ['M2.5', 8],
      ['M3', 8],
      ['M4', 10],
      ['M5', 12],
      ['M6', 14],
    ];

    for (const [boltSize, expectedLength] of sizes) {
      const plate: Plate = {
        kind: 'plate',
        slug: `plate-${boltSize}`,
        name: `Plate ${boltSize}`,
        grid: '3x2',
        thickness: 5.3,
        beltWidth: 38,
        scadFile: 'scad/test.scad',
        stlFile: 'test.stl',
        holes: [hole('bolt_1_1', 0, 0, boltSize)],
        beltMountHoles: [],
      };
      const mod: Module = {
        id: `mod-${boltSize}`,
        name: `Module ${boltSize}`,
        mount: plate,
        attachments: [],
      };
      const belt: Belt = {
        slug: 'test-belt',
        name: 'Test Belt',
        width: 38,
        slots: [{ kind: 'single', moduleId: `mod-${boltSize}`, angleDeg: 0 }],
      };

      const result = hardwareList(belt, [mod], new Map());
      const row = result.rows.find((r) => r.boltSize === boltSize);
      expect(row, `Expected row for ${boltSize}`).toBeDefined();
      expect(row!.lengthMm, `Expected ${boltSize} → ${expectedLength}mm`).toBe(expectedLength);
    }
  });
});
