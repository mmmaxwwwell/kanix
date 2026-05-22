import { describe, it, expect } from 'vitest';
import { printList } from '../../src/lib/editor/print-list';
import type {
  Belt,
  Module,
  Plate,
  HoleSpec,
} from '../../src/lib/editor/types';

// -- Helpers --

function hole(name: string, x: number, y: number, boltSize = 'M3'): HoleSpec {
  return { name, x, y, z: 0, normal: [0, 0, 1], boltSize };
}

function makePlate(slug = 'plate-3x2-test', stlFile = 'plates/test-plate.stl'): Plate {
  const holes: HoleSpec[] = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      holes.push(hole(`bolt_${col + 1}_${row + 1}`, col * 10, row * 10));
    }
  }
  return {
    kind: 'plate',
    slug,
    name: 'Test Plate 3x2',
    grid: '3x2',
    thickness: 5.3,
    beltWidth: 38,
    scadFile: 'scad/test.scad',
    stlFile,
    holes,
    beltMountHoles: [hole('belt_1', 5, -5), hole('belt_2', 15, -5)],
  };
}

function makeRegistry(
  entries: Array<{ slug: string; name: string; stlFile: string; variants?: Array<{ id: string; stlFile: string }> }>,
) {
  return new Map(entries.map((e) => [e.slug, e]));
}

describe('printList', () => {
  it('returns mount and attachment STLs for a single-slot belt', () => {
    const plate = makePlate();
    const mod: Module = {
      id: 'mod-1',
      name: 'Waste Bag Module',
      mount: plate,
      attachments: [
        { attachmentSlug: 'waste-bag', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'mod-1', angleDeg: 0 }],
    };

    const registry = makeRegistry([
      { slug: 'waste-bag', name: 'Waste Bag Dispenser', stlFile: 'waste-bag.stl' },
    ]);

    const result = printList(belt, [mod], registry);

    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].header).toBe('Waste Bag Module');
    expect(result.sections[0].isGroup).toBe(false);
    expect(result.sections[0].rows).toHaveLength(2);

    const plateRow = result.sections[0].rows.find((r) => r.stlFile === 'plates/test-plate.stl');
    expect(plateRow).toBeDefined();
    expect(plateRow!.qty).toBe(1);

    const attRow = result.sections[0].rows.find((r) => r.stlFile === 'waste-bag.stl');
    expect(attRow).toBeDefined();
    expect(attRow!.qty).toBe(1);
    expect(attRow!.name).toBe('Waste Bag Dispenser');
  });

  it('rolls up duplicate STL files by quantity', () => {
    const plate = makePlate();
    const mod: Module = {
      id: 'mod-1',
      name: 'Dual Clip Module',
      mount: plate,
      attachments: [
        { attachmentSlug: 'clip', originCell: { row: 0, col: 0 }, rotation: 0 },
        { attachmentSlug: 'clip', originCell: { row: 0, col: 2 }, rotation: 0 },
      ],
    };
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'mod-1', angleDeg: 0 }],
    };

    const registry = makeRegistry([
      { slug: 'clip', name: 'Attachment Loop', stlFile: 'clip.stl' },
    ]);

    const result = printList(belt, [mod], registry);

    expect(result.sections).toHaveLength(1);
    const clipRow = result.sections[0].rows.find((r) => r.stlFile === 'clip.stl');
    expect(clipRow).toBeDefined();
    expect(clipRow!.qty).toBe(2);
  });

  it('handles variant STL files', () => {
    const plate = makePlate();
    const mod: Module = {
      id: 'mod-1',
      name: 'Clip Module',
      mount: plate,
      attachments: [
        { attachmentSlug: 'clip', variantId: 'small', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'mod-1', angleDeg: 0 }],
    };

    const registry = makeRegistry([
      {
        slug: 'clip',
        name: 'Attachment Loop',
        stlFile: 'clip-default.stl',
        variants: [
          { id: 'small', stlFile: 'clip-small.stl' },
          { id: 'large', stlFile: 'clip-large.stl' },
        ],
      },
    ]);

    const result = printList(belt, [mod], registry);

    const variantRow = result.sections[0].rows.find((r) => r.stlFile === 'clip-small.stl');
    expect(variantRow).toBeDefined();
    expect(variantRow!.name).toBe('Attachment Loop (small)');
    // Should NOT have the default STL
    const defaultRow = result.sections[0].rows.find((r) => r.stlFile === 'clip-default.stl');
    expect(defaultRow).toBeUndefined();
  });

  it('group slots emit all candidates under one header per FR-453', () => {
    const plate1 = makePlate('plate-1', 'plate-a.stl');
    const plate2 = makePlate('plate-2', 'plate-b.stl');

    const mod1: Module = {
      id: 'mod-1',
      name: 'Option A',
      mount: plate1,
      attachments: [
        { attachmentSlug: 'att-a', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const mod2: Module = {
      id: 'mod-2',
      name: 'Option B',
      mount: plate2,
      attachments: [
        { attachmentSlug: 'att-b', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };

    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [
        {
          kind: 'group',
          label: 'E-Collar Holster',
          candidateModuleIds: ['mod-1', 'mod-2'],
          angleDeg: 90,
        },
      ],
    };

    const registry = makeRegistry([
      { slug: 'att-a', name: 'Holster A', stlFile: 'holster-a.stl' },
      { slug: 'att-b', name: 'Holster B', stlFile: 'holster-b.stl' },
    ]);

    const result = printList(belt, [mod1, mod2], registry);

    expect(result.sections).toHaveLength(1);
    const section = result.sections[0];
    expect(section.header).toBe('E-Collar Holster');
    expect(section.isGroup).toBe(true);

    // All candidates' STLs should be present
    const stlFiles = section.rows.map((r) => r.stlFile).sort();
    expect(stlFiles).toContain('holster-a.stl');
    expect(stlFiles).toContain('holster-b.stl');
    expect(stlFiles).toContain('plate-a.stl');
    expect(stlFiles).toContain('plate-b.stl');
  });

  it('group slot deduplicates shared STLs across candidates', () => {
    const sharedPlate = makePlate('plate-shared', 'shared-plate.stl');

    const mod1: Module = {
      id: 'mod-1',
      name: 'Option A',
      mount: { ...sharedPlate },
      attachments: [
        { attachmentSlug: 'att-a', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const mod2: Module = {
      id: 'mod-2',
      name: 'Option B',
      mount: { ...sharedPlate },
      attachments: [
        { attachmentSlug: 'att-b', originCell: { row: 0, col: 0 }, rotation: 0 },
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
          candidateModuleIds: ['mod-1', 'mod-2'],
          angleDeg: 0,
        },
      ],
    };

    const registry = makeRegistry([
      { slug: 'att-a', name: 'Att A', stlFile: 'att-a.stl' },
      { slug: 'att-b', name: 'Att B', stlFile: 'att-b.stl' },
    ]);

    const result = printList(belt, [mod1, mod2], registry);

    // Shared plate STL should appear once, qty 1 (max across candidates)
    const plateRows = result.sections[0].rows.filter((r) => r.stlFile === 'shared-plate.stl');
    expect(plateRows).toHaveLength(1);
    expect(plateRows[0].qty).toBe(1);
  });

  it('multiple slots produce multiple sections', () => {
    const plate1 = makePlate('p1', 'plate-1.stl');
    const plate2 = makePlate('p2', 'plate-2.stl');

    const mod1: Module = {
      id: 'mod-1',
      name: 'Module A',
      mount: plate1,
      attachments: [],
    };
    const mod2: Module = {
      id: 'mod-2',
      name: 'Module B',
      mount: plate2,
      attachments: [],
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

    const result = printList(belt, [mod1, mod2], new Map());

    expect(result.sections).toHaveLength(2);
    expect(result.sections[0].header).toBe('Module A');
    expect(result.sections[1].header).toBe('Module B');
  });

  it('returns empty sections for a belt with no slots', () => {
    const belt: Belt = {
      slug: 'empty-belt',
      name: 'Empty Belt',
      width: 38,
      slots: [],
    };

    const result = printList(belt, [], new Map());

    expect(result.sections).toEqual([]);
  });

  it('skips unknown module references gracefully', () => {
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'nonexistent', angleDeg: 0 }],
    };

    const result = printList(belt, [], new Map());

    expect(result.sections).toEqual([]);
  });

  it('produces identical output for editor vs SSG call per FR-704 (snapshot)', () => {
    const plate = makePlate();
    const mod: Module = {
      id: 'mod-1',
      name: 'Test Module',
      mount: plate,
      attachments: [
        { attachmentSlug: 'att', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'mod-1', angleDeg: 0 }],
    };
    const registry = makeRegistry([
      { slug: 'att', name: 'Test Att', stlFile: 'test-att.stl' },
    ]);

    // Call twice — simulating editor and SSG using the same generator
    const editorResult = printList(belt, [mod], registry);
    const ssgResult = printList(belt, [mod], registry);

    expect(editorResult).toEqual(ssgResult);
    expect(editorResult).toMatchSnapshot();
  });
});
