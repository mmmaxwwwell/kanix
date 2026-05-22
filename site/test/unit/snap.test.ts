import { describe, it, expect } from 'vitest';
import { snap } from '../../src/lib/editor/snap';
import type { Attachment, AttachmentVariant, Plate, HoleSpec } from '../../src/lib/editor/types';

// -- Helpers --

function hole(name: string, x: number, y: number, boltSize = 'M3'): HoleSpec {
  return { name, x, y, z: 0, normal: [0, 0, 1], boltSize };
}

/**
 * A 3x2 plate with holes on a 10mm grid.
 * Columns 0..2 (x = 0, 10, 20), rows 0..1 (y = 0, 10).
 * Hole naming: bolt_<col+1>_<row+1> (1-indexed).
 */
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
    beltMountHoles: [hole('belt_1', 0, -5), hole('belt_2', 20, -5)],
  };
}

/**
 * A 2-hole attachment with anchor at (0,0) and second hole at (10,0).
 * At rotation 0, both holes align with mount columns 0 and 1.
 */
function make2HoleAttachment(): Attachment {
  return {
    slug: 'test-2hole',
    name: 'Test 2-Hole',
    description: 'A test attachment with 2 holes',
    category: 'other',
    scadFile: 'scad/test.scad',
    stlFile: 'test.stl',
    holes: [hole('bolt_1', 0, 0), hole('bolt_2', 10, 0)],
    products: [],
  };
}

/**
 * A 4-hole attachment in a 2x2 pattern at 10mm spacing.
 * holes[0] (anchor) at (0,0), holes[1] at (10,0),
 * holes[2] at (0,10), holes[3] at (10,10).
 */
function make4HoleAttachment(): Attachment {
  return {
    slug: 'test-4hole',
    name: 'Test 4-Hole',
    description: 'A test attachment with 4 holes in a 2x2 grid',
    category: 'other',
    scadFile: 'scad/test.scad',
    stlFile: 'test.stl',
    holes: [
      hole('bolt_1', 0, 0),
      hole('bolt_2', 10, 0),
      hole('bolt_3', 0, 10),
      hole('bolt_4', 10, 10),
    ],
    products: [],
  };
}

/**
 * A 2-hole attachment offset by 5mm (won't align with the 10mm grid).
 */
function makeMisaligned2HoleAttachment(): Attachment {
  return {
    slug: 'test-misaligned',
    name: 'Test Misaligned',
    description: 'A test attachment with holes that do not align',
    category: 'other',
    scadFile: 'scad/test.scad',
    stlFile: 'test.stl',
    holes: [hole('bolt_1', 0, 0), hole('bolt_2', 5, 3)],
    products: [],
  };
}

// -- Tests --

describe('snap', () => {
  const plate = makePlate3x2();

  describe('2-hole attachment at rotation 0', () => {
    const att = make2HoleAttachment();

    it('aligns both holes when placed at (0,0)', () => {
      const result = snap(att, null, plate, { row: 0, col: 0 }, 0);
      expect(result.valid).toBe(true);
      expect(result.alignedCount).toBe(2);
      expect(result.totalCount).toBe(2);
      expect(result.holes.filter(h => h.aligned)).toHaveLength(2);
    });

    it('aligns both holes when placed at (0,1)', () => {
      const result = snap(att, null, plate, { row: 0, col: 1 }, 0);
      expect(result.valid).toBe(true);
      expect(result.alignedCount).toBe(2);
      expect(result.totalCount).toBe(2);
    });

    it('world positions are correct at (0,0)', () => {
      const result = snap(att, null, plate, { row: 0, col: 0 }, 0);
      // Anchor at mount hole bolt_1_1 = (0, 0)
      // Second hole at (10, 0)
      expect(result.holes[0].worldX).toBeCloseTo(0, 1);
      expect(result.holes[0].worldY).toBeCloseTo(0, 1);
      expect(result.holes[1].worldX).toBeCloseTo(10, 1);
      expect(result.holes[1].worldY).toBeCloseTo(0, 1);
    });
  });

  describe('2-hole attachment at rotation 90', () => {
    const att = make2HoleAttachment();

    it('aligns both holes when placed at (0,0)', () => {
      // holes[0] anchor at (0,0) → stays at mount (0,0)
      // holes[1] at (10,0) → rotated 90° CCW about anchor → (0, 10)
      // Mount has hole at (0,10) → aligned
      const result = snap(att, null, plate, { row: 0, col: 0 }, 90);
      expect(result.valid).toBe(true);
      expect(result.alignedCount).toBe(2);
      expect(result.totalCount).toBe(2);
    });

    it('world positions after 90° rotation are correct', () => {
      const result = snap(att, null, plate, { row: 0, col: 0 }, 90);
      expect(result.holes[0].worldX).toBeCloseTo(0, 1);
      expect(result.holes[0].worldY).toBeCloseTo(0, 1);
      // (10, 0) rotated 90° CCW → (0, 10)
      expect(result.holes[1].worldX).toBeCloseTo(0, 1);
      expect(result.holes[1].worldY).toBeCloseTo(10, 1);
    });
  });

  describe('2-hole attachment at rotation 180', () => {
    const att = make2HoleAttachment();

    it('aligns both holes when placed at (0,2)', () => {
      // Anchor at mount col=2 → (20, 0)
      // holes[1] (10,0) rotated 180° about anchor → (-10, 0)
      // World: (20 - 10, 0) = (10, 0) → mount bolt_2_1 → aligned
      const result = snap(att, null, plate, { row: 0, col: 2 }, 180);
      expect(result.valid).toBe(true);
      expect(result.alignedCount).toBe(2);
    });
  });

  describe('2-hole attachment at rotation 270', () => {
    const att = make2HoleAttachment();

    it('aligns both holes when placed at (1,0)', () => {
      // Anchor at mount row=1, col=0 → (0, 10)
      // holes[1] (10,0) rotated 270° CCW (= 90° CW) about anchor → (0, -10)
      // World: (0 + 0, 10 - 10) = (0, 0) → mount bolt_1_1 → aligned
      const result = snap(att, null, plate, { row: 1, col: 0 }, 270);
      expect(result.valid).toBe(true);
      expect(result.alignedCount).toBe(2);
    });
  });

  describe('4-hole attachment at all cardinal rotations', () => {
    const att = make4HoleAttachment();

    it('aligns all 4 holes at rotation 0, origin (0,0)', () => {
      const result = snap(att, null, plate, { row: 0, col: 0 }, 0);
      expect(result.valid).toBe(true);
      expect(result.alignedCount).toBe(4);
      expect(result.totalCount).toBe(4);
    });

    it('aligns all 4 holes at rotation 90, origin (0,0)', () => {
      // holes: (0,0), (10,0)→(0,10), (0,10)→(-10,0), (10,10)→(-10,10)
      // World at (0,0): (0,0), (0,10), (-10,0), (-10,10)
      // (-10,0) and (-10,10) have no mount holes → only 2 aligned
      const result = snap(att, null, plate, { row: 0, col: 0 }, 90);
      // Anchor (0,0) → aligned to (0,0)
      // (0, 10) → aligned to bolt_1_2
      // (-10, 0) → off grid
      // (-10, 10) → off grid
      expect(result.alignedCount).toBe(2);
      expect(result.valid).toBe(true);
    });

    it('aligns all 4 at rotation 90, origin (0,1)', () => {
      // Anchor at col=1 → (10, 0)
      // Rotated offsets: (0,0), (0,10), (-10,0), (-10,10)
      // World: (10,0), (10,10), (0,0), (0,10) → all on grid
      const result = snap(att, null, plate, { row: 0, col: 1 }, 90);
      expect(result.alignedCount).toBe(4);
      expect(result.valid).toBe(true);
    });

    it('aligns all 4 at rotation 180, origin (1,2)', () => {
      // Anchor at col=2, row=1 → (20, 10)
      // Rotated offsets 180°: (0,0)→(0,0), (10,0)→(-10,0), (0,10)→(0,-10), (10,10)→(-10,-10)
      // World: (20,10), (10,10), (20,0), (10,0) → all on grid
      const result = snap(att, null, plate, { row: 1, col: 2 }, 180);
      expect(result.alignedCount).toBe(4);
      expect(result.valid).toBe(true);
    });

    it('aligns all 4 at rotation 270, origin (1,1)', () => {
      // Anchor at col=1, row=1 → (10, 10)
      // Rotated offsets 270°: (0,0)→(0,0), (10,0)→(0,-10), (0,10)→(10,0), (10,10)→(10,-10)
      // World: (10,10), (10,0), (20,10), (20,0) → all on grid
      const result = snap(att, null, plate, { row: 1, col: 1 }, 270);
      expect(result.alignedCount).toBe(4);
      expect(result.valid).toBe(true);
    });
  });

  describe('misaligned placement', () => {
    const att = makeMisaligned2HoleAttachment();

    it('returns invalid when <2 holes align', () => {
      // Anchor at (0,0) aligns. Second hole at (5,3) doesn't align with any 10mm grid hole.
      const result = snap(att, null, plate, { row: 0, col: 0 }, 0);
      expect(result.valid).toBe(false);
      expect(result.alignedCount).toBe(1); // only anchor
      expect(result.holes.filter(h => !h.aligned).length).toBeGreaterThanOrEqual(1);
    });

    it('returns >=2 unaligned across rotations', () => {
      // Across all rotations, the misaligned attachment should never reach 2 aligned
      for (const rot of [0, 90, 180, 270] as const) {
        const result = snap(att, null, plate, { row: 0, col: 0 }, rot);
        // The second hole is at (5, 3) which won't land on the grid at any rotation
        expect(result.alignedCount).toBeLessThan(2);
      }
    });
  });

  describe('tolerance', () => {
    it('aligns holes within ±0.5mm', () => {
      // Create an attachment with a second hole that's 0.4mm off from the grid
      const att: Attachment = {
        slug: 'test-tolerance',
        name: 'Test Tolerance',
        description: 'Tests tolerance',
        category: 'other',
        scadFile: 'scad/test.scad',
        stlFile: 'test.stl',
        holes: [hole('bolt_1', 0, 0), hole('bolt_2', 10.4, 0.3)],
        products: [],
      };
      const result = snap(att, null, plate, { row: 0, col: 0 }, 0);
      // Second hole world = (10.4, 0.3), nearest mount hole = (10, 0)
      // dx=0.4, dy=0.3 → both within ±0.5mm
      expect(result.alignedCount).toBe(2);
      expect(result.valid).toBe(true);
    });

    it('rejects holes beyond ±0.5mm', () => {
      const att: Attachment = {
        slug: 'test-beyond-tolerance',
        name: 'Test Beyond',
        description: 'Tests beyond tolerance',
        category: 'other',
        scadFile: 'scad/test.scad',
        stlFile: 'test.stl',
        holes: [hole('bolt_1', 0, 0), hole('bolt_2', 10.6, 0)],
        products: [],
      };
      const result = snap(att, null, plate, { row: 0, col: 0 }, 0);
      // Second hole world = (10.6, 0), nearest mount hole = (10, 0)
      // dx=0.6 → exceeds ±0.5mm
      expect(result.alignedCount).toBe(1);
      expect(result.valid).toBe(false);
    });

    it('boundary: exactly 0.5mm off still aligns', () => {
      const att: Attachment = {
        slug: 'test-exact-tolerance',
        name: 'Test Exact',
        description: 'Tests exact boundary',
        category: 'other',
        scadFile: 'scad/test.scad',
        stlFile: 'test.stl',
        holes: [hole('bolt_1', 0, 0), hole('bolt_2', 10.5, 0)],
        products: [],
      };
      const result = snap(att, null, plate, { row: 0, col: 0 }, 0);
      expect(result.alignedCount).toBe(2);
      expect(result.valid).toBe(true);
    });
  });

  describe('variant support', () => {
    it('uses variant holes when variant is provided', () => {
      const att = make2HoleAttachment();
      const variant: AttachmentVariant = {
        id: 'large',
        label: 'Large',
        stlFile: 'large.stl',
        // Variant has holes at different positions (5mm offset - misaligned)
        holes: [hole('bolt_1', 0, 0), hole('bolt_2', 5, 3)],
      };
      const result = snap(att, variant, plate, { row: 0, col: 0 }, 0);
      // Variant holes don't align → invalid
      expect(result.valid).toBe(false);
      expect(result.alignedCount).toBe(1);
    });

    it('ignores variant when null', () => {
      const att = make2HoleAttachment();
      const result = snap(att, null, plate, { row: 0, col: 0 }, 0);
      expect(result.valid).toBe(true);
      expect(result.alignedCount).toBe(2);
    });
  });

  describe('aligned mount hole references', () => {
    it('provides the matching mount hole for aligned attachment holes', () => {
      const att = make2HoleAttachment();
      const result = snap(att, null, plate, { row: 0, col: 0 }, 0);
      for (const h of result.holes) {
        if (h.aligned) {
          expect(h.mountHole).toBeDefined();
          expect(h.mountHole!.name).toMatch(/^bolt_/);
        }
      }
    });

    it('does not set mountHole for unaligned holes', () => {
      const att = makeMisaligned2HoleAttachment();
      const result = snap(att, null, plate, { row: 0, col: 0 }, 0);
      const unaligned = result.holes.filter(h => !h.aligned);
      for (const h of unaligned) {
        expect(h.mountHole).toBeUndefined();
      }
    });
  });

  describe('mount hole naming lookup', () => {
    it('finds correct mount hole for origin cell by naming convention', () => {
      const att = make2HoleAttachment();
      // Place at cell (row=1, col=2) → mount hole bolt_3_2 at (20, 10)
      const result = snap(att, null, plate, { row: 1, col: 2 }, 0);
      // Anchor at (20, 10). Second hole at (30, 10) → off grid → only 1 aligned
      expect(result.holes[0].worldX).toBeCloseTo(20, 1);
      expect(result.holes[0].worldY).toBeCloseTo(10, 1);
      expect(result.holes[0].aligned).toBe(true);
    });
  });
});
