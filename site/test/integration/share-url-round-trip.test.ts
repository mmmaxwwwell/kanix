import { describe, it, expect } from 'vitest';
import type { Module, Belt, ExportBundle } from '../../src/lib/editor/types';
import { buildExportBundle } from '../../src/components/editor/ImportExportDialog';
import { encode, EncodingError } from '../../src/lib/share/encode';
import { decode } from '../../src/lib/share/decode';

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

describe('Share URL round-trip (SC-006)', () => {
  const mod1 = makeModule('mod-1', 'Module One');
  const belt1 = makeBelt('belt-alpha', 'Belt Alpha', ['mod-1']);

  it('encode Belt → URL string → decode → deep-equal', async () => {
    const bundle = buildExportBundle([mod1], [belt1]);
    const encoded = await encode(bundle);

    // Encoded string is valid base64url
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);

    // Decode and assert deep equality
    const decoded = await decode(encoded);
    expect(decoded).toEqual(bundle);
  });

  it('round-trips a belt with multiple modules', async () => {
    const mod2 = makeModule('mod-2', 'Module Two');
    const belt2 = makeBelt('belt-beta', 'Belt Beta', ['mod-1', 'mod-2']);
    const bundle = buildExportBundle([mod1, mod2], [belt2]);

    const encoded = await encode(bundle);
    const decoded = await decode(encoded);
    expect(decoded).toEqual(bundle);
  });

  it('tampered URL throws EncodingError', async () => {
    const bundle = buildExportBundle([mod1], [belt1]);
    const encoded = await encode(bundle);

    // Flip characters in the middle to corrupt the gzip stream
    const mid = Math.floor(encoded.length / 2);
    const tampered = encoded.slice(0, mid) + 'ZZZZ' + encoded.slice(mid + 4);

    await expect(decode(tampered)).rejects.toThrow(EncodingError);
  });

  it('oversized payload → encode refuses with EncodingError', async () => {
    // Generate enough random-ish data that gzip can't compress below 8KB
    const largeModules = Array.from({ length: 200 }, (_, i) => {
      const rand = Math.random().toString(36).slice(2);
      return makeModule(
        `m${i}-${rand}`,
        `Module ${i} ${Math.random().toString(36).repeat(10)}`,
      );
    });
    const bundle = buildExportBundle(largeModules, []);

    await expect(encode(bundle)).rejects.toThrow(EncodingError);
    await expect(encode(bundle)).rejects.toThrow(/8192/);
  });
});
