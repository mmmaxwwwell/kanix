import { describe, it, expect } from 'vitest';
import { encode, EncodingError } from '../../src/lib/share/encode';
import { decode } from '../../src/lib/share/decode';
import type { ExportBundle } from '../../src/lib/editor/types';

function makeHole(name: string, x: number, y: number) {
  return { name, x, y, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: 'M3' };
}

const validBundle: ExportBundle = {
  schemaVersion: 1,
  modules: [
    {
      id: 'm1',
      name: 'Test Module',
      mount: {
        kind: 'plate',
        slug: 'plate-3x2-38x5',
        name: '3x2 Plate',
        grid: '3x2',
        thickness: 5.3,
        beltWidth: 38,
        scadFile: 'scad/plate-3x2.scad',
        stlFile: 'plate-3x2.stl',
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
        { attachmentSlug: 'carabiner-clip', originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    },
  ],
  belts: [
    {
      slug: 'test-belt',
      name: 'Test Belt',
      width: 38,
      slots: [{ kind: 'single', moduleId: 'm1', angleDeg: 0 }],
    },
  ],
};

describe('share/encode + decode', () => {
  it('round-trips a valid ExportBundle', async () => {
    const encoded = await encode(validBundle);
    const decoded = await decode(encoded);
    expect(decoded).toEqual(validBundle);
  });

  it('round-trips an empty bundle', async () => {
    const bundle: ExportBundle = { schemaVersion: 1, modules: [], belts: [] };
    const encoded = await encode(bundle);
    const decoded = await decode(encoded);
    expect(decoded).toEqual(bundle);
  });

  it('produces a base64url string (no padding, URL-safe chars)', async () => {
    const encoded = await encode(validBundle);
    // base64url: only [A-Za-z0-9_-]
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('throws EncodingError for bit-flipped payload', async () => {
    const encoded = await encode(validBundle);
    // Flip bits in the middle of the payload
    const mid = Math.floor(encoded.length / 2);
    const corrupted = encoded.slice(0, mid) + 'XXXX' + encoded.slice(mid + 4);
    await expect(decode(corrupted)).rejects.toThrow(EncodingError);
  });

  it('throws EncodingError for invalid base64url characters', async () => {
    await expect(decode('not valid base64!!!')).rejects.toThrow(EncodingError);
  });

  it('throws EncodingError when encoded payload exceeds 8KB', async () => {
    // Create a bundle large enough that even after gzip it exceeds 8KB.
    // Random-ish data compresses poorly.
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
    const largeBundle: ExportBundle = {
      schemaVersion: 1,
      modules: largeModules,
      belts: [],
    };
    await expect(encode(largeBundle)).rejects.toThrow(EncodingError);
    await expect(encode(largeBundle)).rejects.toThrow(/8192/);
  });

  it('throws EncodingError for invalid JSON after decompression', async () => {
    // Manually create a gzip of non-JSON, encode it
    const badJson = new TextEncoder().encode('not json {{{');
    const compressed = await gzipCompress(badJson);
    const b64 = toBase64url(compressed);

    await expect(decode(b64)).rejects.toThrow(EncodingError);
    await expect(decode(b64)).rejects.toThrow(/JSON/);
  });

  it('throws EncodingError for valid JSON that fails schema validation', async () => {
    // schemaVersion 99 fails the schema check
    const badBundle = JSON.stringify({ schemaVersion: 99, modules: [], belts: [] });
    const compressed = await gzipCompress(new TextEncoder().encode(badBundle));
    const b64 = toBase64url(compressed);

    await expect(decode(b64)).rejects.toThrow(EncodingError);
    await expect(decode(b64)).rejects.toThrow(/schema validation/);
  });
});

/** Helper: gzip compress a Uint8Array */
async function gzipCompress(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  const reader = cs.readable.getReader();
  writer.write(data);
  writer.close();

  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    totalLength += value.byteLength;
  }
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

/** Helper: Uint8Array → base64url (no padding) */
function toBase64url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
