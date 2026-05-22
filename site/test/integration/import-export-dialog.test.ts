import { describe, it, expect } from 'vitest';
import * as v from 'valibot';
import type { Module, Belt, ExportBundle } from '../../src/lib/editor/types';
import { ExportBundleSchema } from '../../src/lib/editor/schemas';
import { buildExportBundle } from '../../src/components/editor/ImportExportDialog';
import { CURRENT_VERSION } from '../../src/lib/migrations/index';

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
        { name: 'bolt_1_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_2_1', x: 10, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_3_1', x: 20, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_1_2', x: 0, y: 10, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_2_2', x: 10, y: 10, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_3_2', x: 20, y: 10, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
      ],
      beltMountHoles: [
        { name: 'belt_1', x: 0, y: 0, z: -5, normal: [0, 0, -1], boltSize: 'M3' },
        { name: 'belt_2', x: 20, y: 0, z: -5, normal: [0, 0, -1], boltSize: 'M3' },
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

describe('ImportExportDialog — export bundle (FR-550, FR-551, IC-004)', () => {
  const mod1 = makeModule('mod-1', 'Module One');
  const mod2 = makeModule('mod-2', 'Module Two');
  const mod3 = makeModule('mod-3', 'Module Three');
  const belt1 = makeBelt('belt-alpha', 'Belt Alpha', ['mod-1', 'mod-2']);
  const belt2 = makeBelt('belt-beta', 'Belt Beta', ['mod-3']);

  it('export with all entries produces valid ExportBundle', () => {
    const bundle = buildExportBundle([mod1, mod2, mod3], [belt1, belt2]);

    expect(bundle.schemaVersion).toBe(CURRENT_VERSION);
    expect(bundle.modules).toHaveLength(3);
    expect(bundle.belts).toHaveLength(2);

    // Validate against valibot schema
    const result = v.safeParse(ExportBundleSchema, bundle);
    expect(result.success).toBe(true);
  });

  it('export with subset of modules produces only selected modules', () => {
    // Simulate user checking only mod-1 and mod-3
    const selected = [mod1, mod3];
    const bundle = buildExportBundle(selected, [belt1, belt2]);

    expect(bundle.modules).toHaveLength(2);
    expect(bundle.modules.map((m) => m.id)).toEqual(['mod-1', 'mod-3']);
    expect(bundle.belts).toHaveLength(2);

    const result = v.safeParse(ExportBundleSchema, bundle);
    expect(result.success).toBe(true);
  });

  it('export with subset of belts produces only selected belts', () => {
    const bundle = buildExportBundle([mod1, mod2, mod3], [belt2]);

    expect(bundle.belts).toHaveLength(1);
    expect(bundle.belts[0].slug).toBe('belt-beta');
    expect(bundle.modules).toHaveLength(3);

    const result = v.safeParse(ExportBundleSchema, bundle);
    expect(result.success).toBe(true);
  });

  it('export with mixed subset produces correct entries', () => {
    // Only mod-2 and belt-alpha
    const bundle = buildExportBundle([mod2], [belt1]);

    expect(bundle.modules).toHaveLength(1);
    expect(bundle.modules[0].id).toBe('mod-2');
    expect(bundle.belts).toHaveLength(1);
    expect(bundle.belts[0].slug).toBe('belt-alpha');

    const result = v.safeParse(ExportBundleSchema, bundle);
    expect(result.success).toBe(true);
  });

  it('export with no entries produces valid empty bundle', () => {
    const bundle = buildExportBundle([], []);

    expect(bundle.schemaVersion).toBe(CURRENT_VERSION);
    expect(bundle.modules).toHaveLength(0);
    expect(bundle.belts).toHaveLength(0);

    const result = v.safeParse(ExportBundleSchema, bundle);
    expect(result.success).toBe(true);
  });

  it('exported JSON is valid JSON with application/json content type shape', () => {
    const bundle = buildExportBundle([mod1], [belt1]);
    const json = JSON.stringify(bundle, null, 2);

    // Round-trip: parse back and validate
    const parsed = JSON.parse(json) as ExportBundle;
    expect(parsed.schemaVersion).toBe(CURRENT_VERSION);
    expect(parsed.modules).toHaveLength(1);
    expect(parsed.belts).toHaveLength(1);

    const result = v.safeParse(ExportBundleSchema, parsed);
    expect(result.success).toBe(true);
  });

  it('schemaVersion matches CURRENT_VERSION from migrations', () => {
    const bundle = buildExportBundle([mod1], [belt1]);
    expect(bundle.schemaVersion).toBe(1);
    expect(bundle.schemaVersion).toBe(CURRENT_VERSION);
  });
});
