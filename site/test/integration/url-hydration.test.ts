import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Module, Belt, ExportBundle } from '../../src/lib/editor/types';
import { encode } from '../../src/lib/share/encode';
import { decode } from '../../src/lib/share/decode';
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

const testModule = makeModule('m1', 'Test Module');
const testBelt = makeBelt('test-belt', 'Test Belt', ['m1']);
const testBundle: ExportBundle = {
  schemaVersion: CURRENT_VERSION,
  modules: [testModule],
  belts: [testBelt],
};

describe('URL hydration (FR-603, FR-604)', () => {
  let originalLocation: Location;

  beforeEach(() => {
    originalLocation = window.location;
  });

  afterEach(() => {
    // Restore location if mocked
    vi.restoreAllMocks();
  });

  it('decodes a valid ?config= payload and returns the correct ExportBundle', async () => {
    const encoded = await encode(testBundle);
    const decoded = await decode(encoded);
    expect(decoded).toEqual(testBundle);
    expect(decoded.modules).toHaveLength(1);
    expect(decoded.modules[0].id).toBe('m1');
    expect(decoded.modules[0].name).toBe('Test Module');
    expect(decoded.belts).toHaveLength(1);
    expect(decoded.belts[0].slug).toBe('test-belt');
    expect(decoded.belts[0].name).toBe('Test Belt');
    expect(decoded.belts[0].slots).toHaveLength(1);
  });

  it('throws on a bit-flipped ?config= payload (corruption banner case)', async () => {
    const encoded = await encode(testBundle);
    // Flip bits in the middle of the payload to corrupt it
    const mid = Math.floor(encoded.length / 2);
    const corrupted = encoded.slice(0, mid) + 'ZZZZ' + encoded.slice(mid + 4);

    await expect(decode(corrupted)).rejects.toThrow();
  });

  it('throws on completely invalid base64url', async () => {
    await expect(decode('not-valid!!!')).rejects.toThrow();
  });

  it('throws on valid gzip but invalid JSON schema', async () => {
    // Encode a bundle with invalid schema version
    const badBundle = { schemaVersion: 999, modules: [], belts: [] };
    const json = JSON.stringify(badBundle);
    const jsonBytes = new TextEncoder().encode(json);

    // Compress
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    const reader = cs.readable.getReader();
    writer.write(jsonBytes);
    writer.close();

    const chunks: Uint8Array[] = [];
    let totalLength = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      totalLength += value.byteLength;
    }
    const compressed = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
      compressed.set(chunk, offset);
      offset += chunk.byteLength;
    }

    // base64url encode
    let binary = '';
    for (let i = 0; i < compressed.length; i++) {
      binary += String.fromCharCode(compressed[i]);
    }
    const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

    await expect(decode(b64)).rejects.toThrow(/schema validation/);
  });

  it('round-trips a multi-belt multi-module bundle correctly', async () => {
    const mod1 = makeModule('m1', 'Module A');
    const mod2 = makeModule('m2', 'Module B');
    const belt1 = makeBelt('belt-1', 'Belt One', ['m1']);
    const belt2 = makeBelt('belt-2', 'Belt Two', ['m2']);
    const bundle: ExportBundle = {
      schemaVersion: CURRENT_VERSION,
      modules: [mod1, mod2],
      belts: [belt1, belt2],
    };

    const encoded = await encode(bundle);
    const decoded = await decode(encoded);
    expect(decoded).toEqual(bundle);
    expect(decoded.modules).toHaveLength(2);
    expect(decoded.belts).toHaveLength(2);
  });
});
