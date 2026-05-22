import { describe, it, expect } from 'vitest';
import type { Module, Belt, ExportBundle } from '../../src/lib/editor/types';
import { encode, EncodingError } from '../../src/lib/share/encode';
import { buildShareBundle, buildShareUrl, tryEncode } from '../../src/components/editor/ShareLinkDialog';
import { CURRENT_VERSION } from '../../src/lib/migrations/index';

function makeHole(name: string, x: number, y: number) {
  return { name, x, y, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: 'M3' };
}

function makeModule(id: string, name: string): Module {
  return {
    id,
    name,
    mount: {
      kind: 'plate' as const,
      slug: 'test-plate',
      name: 'Test Plate',
      grid: '3x2' as const,
      thickness: 5.3 as const,
      beltWidth: 38 as const,
      scadFile: 'scad/test.scad',
      stlFile: 'models/test.stl',
      holes: [
        makeHole('bolt_1_1', 0, 0),
        makeHole('bolt_2_1', 10, 0),
        makeHole('bolt_3_1', 20, 0),
        makeHole('bolt_1_2', 0, 10),
        makeHole('bolt_2_2', 10, 10),
        makeHole('bolt_3_2', 20, 10),
      ],
      beltMountHoles: [
        makeHole('belt_1', 0, -5),
        makeHole('belt_2', 20, -5),
      ],
    },
    attachments: [
      {
        attachmentSlug: 'test-attachment',
        originCell: { row: 0, col: 0 },
        rotation: 0 as const,
      },
    ],
  };
}

function makeBelt(slug: string, name: string, moduleIds: string[]): Belt {
  return {
    slug,
    name,
    width: 38 as const,
    slots: moduleIds.map((id) => ({
      kind: 'single' as const,
      moduleId: id,
      angleDeg: 0,
    })),
  };
}

describe('ShareLinkDialog — share URL generation (FR-600..FR-605)', () => {
  const mod1 = makeModule('mod-1', 'Module One');
  const mod2 = makeModule('mod-2', 'Module Two');
  const belt1 = makeBelt('test-belt', 'Test Belt', ['mod-1', 'mod-2']);

  describe('buildShareBundle', () => {
    it('produces ExportBundle with schemaVersion, belt, and referenced modules', () => {
      const bundle = buildShareBundle(belt1, [mod1, mod2]);

      expect(bundle.schemaVersion).toBe(CURRENT_VERSION);
      expect(bundle.belts).toHaveLength(1);
      expect(bundle.belts[0].slug).toBe('test-belt');
      expect(bundle.modules).toHaveLength(2);
      expect(bundle.modules.map((m) => m.id)).toEqual(['mod-1', 'mod-2']);
    });
  });

  describe('buildShareUrl (FR-600)', () => {
    it('produces URL in expected shape with ?config= param', () => {
      const url = buildShareUrl('abc123');

      // In jsdom, origin is typically empty or 'http://localhost'
      expect(url).toContain('/belt-editor/?config=abc123');
    });
  });

  describe('tryEncode', () => {
    it('returns encoded string for a normal-sized bundle', async () => {
      const bundle = buildShareBundle(belt1, [mod1, mod2]);
      const result = await tryEncode(bundle);

      expect(result.encoded).toBeTruthy();
      expect(result.oversized).toBe(false);
      expect(result.error).toBeNull();
    });

    it('URL contains base64url-encoded config param', async () => {
      const bundle = buildShareBundle(belt1, [mod1]);
      const result = await tryEncode(bundle);

      expect(result.encoded).toBeTruthy();
      // base64url: only [A-Za-z0-9_-]
      expect(result.encoded).toMatch(/^[A-Za-z0-9_-]+$/);

      const url = buildShareUrl(result.encoded!);
      expect(url).toMatch(/\/belt-editor\/\?config=[A-Za-z0-9_-]+$/);
    });

    it('returns oversized=true when config exceeds 8KB (FR-602)', async () => {
      // Create a bundle large enough that gzip output exceeds 8KB
      const largeModules = Array.from({ length: 200 }, (_, i) => ({
        id: `m${i}-${Math.random().toString(36).slice(2)}`,
        name: `Module ${i} ${Math.random().toString(36).repeat(10)}`,
        mount: {
          kind: 'plate' as const,
          slug: `plate-${i}-${Math.random().toString(36).slice(2)}`,
          name: `Plate ${i}`,
          grid: '3x2' as const,
          thickness: 5.3 as const,
          beltWidth: 38 as const,
          scadFile: `scad/plate-${i}.scad`,
          stlFile: `plate-${i}.stl`,
          holes: [
            makeHole('bolt_1_1', 0, 0),
            makeHole('bolt_2_1', 10, 0),
            makeHole('bolt_3_1', 20, 0),
            makeHole('bolt_1_2', 0, 10),
            makeHole('bolt_2_2', 10, 10),
            makeHole('bolt_3_2', 20, 10),
          ],
          beltMountHoles: [
            makeHole('belt_1', 0, -5),
            makeHole('belt_2', 20, -5),
          ],
        },
        attachments: [
          { attachmentSlug: `att-${i}`, originCell: { row: 0, col: 0 }, rotation: 0 as const },
        ],
      }));

      const largeBelt = makeBelt('large-belt', 'Large Belt', largeModules.map((m) => m.id));
      const bundle = buildShareBundle(largeBelt, largeModules);
      const result = await tryEncode(bundle);

      expect(result.encoded).toBeNull();
      expect(result.oversized).toBe(true);
      expect(result.error).toBeNull();
    });
  });
});
