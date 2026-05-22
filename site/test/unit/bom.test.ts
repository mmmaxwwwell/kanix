import { describe, it, expect } from 'vitest';
import { bom } from '../../src/lib/editor/bom';
import type {
  Belt,
  Module,
  Plate,
  HoleSpec,
} from '../../src/lib/editor/types';
import type { Product } from '../../src/data/attachments';

// -- Helpers --

function hole(name: string, x: number, y: number, boltSize = 'M3'): HoleSpec {
  return { name, x, y, z: 0, normal: [0, 0, 1], boltSize };
}

function makePlate(): Plate {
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
    beltMountHoles: [hole('belt_1', 5, -5), hole('belt_2', 15, -5)],
  };
}

function makeRegistry(
  entries: Array<{
    slug: string;
    name: string;
    products: Product[];
    variants?: Array<{ id: string; products?: Product[] }>;
  }>,
) {
  return new Map(entries.map((e) => [e.slug, e]));
}

describe('bom', () => {
  it('returns products for a single-slot belt', () => {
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
      {
        slug: 'waste-bag',
        name: 'Waste Bag Dispenser',
        products: [
          { name: 'Earth Rated Bags', url: 'https://amazon.com/dp/bags', required: true },
        ],
      },
    ]);

    const result = bom(belt, [mod], registry);

    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].header).toBe('Waste Bag Module');
    expect(result.sections[0].isGroup).toBe(false);
    expect(result.sections[0].rows).toHaveLength(1);
    expect(result.sections[0].rows[0].name).toBe('Earth Rated Bags');
    expect(result.sections[0].rows[0].url).toBe('https://amazon.com/dp/bags');
    expect(result.sections[0].rows[0].qty).toBe(1);
    expect(result.sections[0].rows[0].required).toBe(true);
  });

  it('deduplicates products by URL within a module', () => {
    const plate = makePlate();
    const mod: Module = {
      id: 'mod-1',
      name: 'Dual Module',
      mount: plate,
      attachments: [
        { attachmentSlug: 'att', originCell: { row: 0, col: 0 }, rotation: 0 },
        { attachmentSlug: 'att', originCell: { row: 0, col: 2 }, rotation: 0 },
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
        slug: 'att',
        name: 'Test Att',
        products: [{ name: 'Product A', url: 'https://amazon.com/dp/a' }],
      },
    ]);

    const result = bom(belt, [mod], registry);

    expect(result.sections[0].rows).toHaveLength(1);
    expect(result.sections[0].rows[0].qty).toBe(2);
  });

  it('includes variant-specific products', () => {
    const plate = makePlate();
    const mod: Module = {
      id: 'mod-1',
      name: 'Variant Module',
      mount: plate,
      attachments: [
        { attachmentSlug: 'att', variantId: 'v1', originCell: { row: 0, col: 0 }, rotation: 0 },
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
        slug: 'att',
        name: 'Test Att',
        products: [{ name: 'Base Product', url: 'https://amazon.com/dp/base' }],
        variants: [
          { id: 'v1', products: [{ name: 'Variant Product', url: 'https://amazon.com/dp/v1' }] },
        ],
      },
    ]);

    const result = bom(belt, [mod], registry);

    const urls = result.sections[0].rows.map((r) => r.url).sort();
    expect(urls).toContain('https://amazon.com/dp/base');
    expect(urls).toContain('https://amazon.com/dp/v1');
  });

  it('group slots emit all candidates\' products as alternatives per FR-454', () => {
    const plate = makePlate();

    const mod1: Module = {
      id: 'mod-1',
      name: 'Option A',
      mount: { ...plate },
      attachments: [
        { attachmentSlug: 'att-a', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const mod2: Module = {
      id: 'mod-2',
      name: 'Option B',
      mount: { ...plate },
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
          label: 'E-Collar Pick',
          candidateModuleIds: ['mod-1', 'mod-2'],
          angleDeg: 90,
        },
      ],
    };

    const registry = makeRegistry([
      {
        slug: 'att-a',
        name: 'Dogtra 200',
        products: [{ name: 'Dogtra 200', url: 'https://amazon.com/dp/dogtra200', required: true }],
      },
      {
        slug: 'att-b',
        name: 'Mini Educator',
        products: [{ name: 'Mini Educator', url: 'https://amazon.com/dp/mini-edu' }],
      },
    ]);

    const result = bom(belt, [mod1, mod2], registry);

    expect(result.sections).toHaveLength(1);
    const section = result.sections[0];
    expect(section.header).toBe('E-Collar Pick');
    expect(section.isGroup).toBe(true);

    const urls = section.rows.map((r) => r.url).sort();
    expect(urls).toContain('https://amazon.com/dp/dogtra200');
    expect(urls).toContain('https://amazon.com/dp/mini-edu');
  });

  it('group slots deduplicate shared products across candidates', () => {
    const plate = makePlate();
    const sharedProduct: Product = {
      name: 'Shared Product',
      url: 'https://amazon.com/dp/shared',
      required: true,
    };

    const mod1: Module = {
      id: 'mod-1',
      name: 'Option A',
      mount: { ...plate },
      attachments: [
        { attachmentSlug: 'att-a', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    const mod2: Module = {
      id: 'mod-2',
      name: 'Option B',
      mount: { ...plate },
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
      { slug: 'att-a', name: 'Att A', products: [sharedProduct] },
      { slug: 'att-b', name: 'Att B', products: [sharedProduct] },
    ]);

    const result = bom(belt, [mod1, mod2], registry);

    const sharedRows = result.sections[0].rows.filter(
      (r) => r.url === 'https://amazon.com/dp/shared',
    );
    expect(sharedRows).toHaveLength(1);
    expect(sharedRows[0].qty).toBe(1);
    expect(sharedRows[0].required).toBe(true);
  });

  it('includes belt-level products separately', () => {
    const belt: Belt = {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 52,
      slots: [],
      beltProducts: [
        { name: 'IDOGEAR 2" Belt', url: 'https://amazon.com/dp/belt', required: true },
      ],
    };

    const result = bom(belt, [], new Map());

    expect(result.sections).toEqual([]);
    expect(result.beltProducts).toHaveLength(1);
    expect(result.beltProducts[0].name).toBe('IDOGEAR 2" Belt');
    expect(result.beltProducts[0].required).toBe(true);
  });

  it('returns empty for a belt with no slots and no belt products', () => {
    const belt: Belt = {
      slug: 'empty-belt',
      name: 'Empty Belt',
      width: 38,
      slots: [],
    };

    const result = bom(belt, [], new Map());

    expect(result.sections).toEqual([]);
    expect(result.beltProducts).toEqual([]);
  });

  it('optional products have required=false', () => {
    const plate = makePlate();
    const mod: Module = {
      id: 'mod-1',
      name: 'Module',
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
      {
        slug: 'att',
        name: 'Test',
        products: [
          { name: 'Optional Product', url: 'https://amazon.com/dp/opt' },
        ],
      },
    ]);

    const result = bom(belt, [mod], registry);

    expect(result.sections[0].rows[0].required).toBe(false);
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
      width: 52,
      slots: [{ kind: 'single', moduleId: 'mod-1', angleDeg: 0 }],
      beltProducts: [
        { name: 'Belt Strap', url: 'https://amazon.com/dp/belt' },
      ],
    };
    const registry = makeRegistry([
      {
        slug: 'att',
        name: 'Test Att',
        products: [{ name: 'Product', url: 'https://amazon.com/dp/p', required: true }],
      },
    ]);

    // Call twice — simulating editor and SSG using the same generator
    const editorResult = bom(belt, [mod], registry);
    const ssgResult = bom(belt, [mod], registry);

    expect(editorResult).toEqual(ssgResult);
    expect(editorResult).toMatchSnapshot();
  });
});
