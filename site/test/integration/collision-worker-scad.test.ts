import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * SC-014 integration test — exercises the collision worker with real
 * STL fixtures rendered from SCAD.
 *
 * - overlap.stl  (20mm cube) — two copies offset by 5mm on X → they overlap
 * - no-overlap.stl (5mm cube) — two copies 100mm apart → no overlap
 *
 * Uses real Three.js + three-mesh-bvh (no mocks for geometry logic).
 */

// ---------------------------------------------------------------------------
// Load STL fixtures from disk
// ---------------------------------------------------------------------------

const fixturesDir = resolve(__dirname, '../fixtures');
const overlapStl = readFileSync(resolve(fixturesDir, 'overlap.stl'));
const noOverlapStl = readFileSync(resolve(fixturesDir, 'no-overlap.stl'));

// ---------------------------------------------------------------------------
// Capture self.postMessage output
// ---------------------------------------------------------------------------

const postedMessages: unknown[] = [];

// @ts-expect-error - mock self.postMessage for worker context
globalThis.self = globalThis;
(globalThis as any).postMessage = (msg: unknown) => {
  postedMessages.push(msg);
};

// ---------------------------------------------------------------------------
// Mock fetch to serve STL fixtures
// ---------------------------------------------------------------------------

function makeResponse(buffer: Buffer): Response {
  const ab = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  );
  return new Response(ab, { status: 200 });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makePair(
  aId: string,
  aUrl: string,
  aTranslation: [number, number, number],
  bId: string,
  bUrl: string,
  bTranslation: [number, number, number],
) {
  return {
    a: {
      id: aId,
      stlUrl: aUrl,
      transform: {
        translation: aTranslation,
        rotation: [0, 0, 0] as [number, number, number],
      },
    },
    b: {
      id: bId,
      stlUrl: bUrl,
      transform: {
        translation: bTranslation,
        rotation: [0, 0, 0] as [number, number, number],
      },
    },
  };
}

interface WorkerResult {
  type: string;
  id: string;
  collisions: Array<{ a: string; b: string; bbox: number[] }>;
  indeterminate: string[];
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('SC-014 — collision worker with SCAD STL fixtures', () => {
  beforeEach(() => {
    postedMessages.length = 0;
    vi.restoreAllMocks();

    // Route fetch to serve the correct STL fixture by URL
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('overlap')) {
          return Promise.resolve(makeResponse(overlapStl));
        }
        if (url.includes('no-overlap')) {
          return Promise.resolve(makeResponse(noOverlapStl));
        }
        return Promise.reject(new Error(`Unknown STL URL: ${url}`));
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects collision between two overlapping SCAD meshes', async () => {
    // Import the worker fresh (real Three.js + three-mesh-bvh, no mocks)
    const workerModule = await import(
      '../../src/lib/collision/worker.ts?test=scad-overlap'
    );
    void workerModule;

    const handler = (globalThis as any).onmessage;
    expect(handler).toBeDefined();

    // Two 20mm cubes: A at origin, B offset 5mm on X → 15mm overlap
    const checkMsg = {
      data: {
        type: 'check',
        id: 'scad-overlap-1',
        pairs: [
          makePair(
            'cube-a', '/models/overlap-a.stl', [0, 0, 0],
            'cube-b', '/models/overlap-b.stl', [5, 0, 0],
          ),
        ],
      },
    } as MessageEvent;

    handler(checkMsg);

    // Wait for async processing
    await vi.waitFor(
      () => {
        expect(postedMessages.length).toBeGreaterThanOrEqual(1);
      },
      { timeout: 5_000 },
    );

    const result = postedMessages[postedMessages.length - 1] as WorkerResult;
    expect(result.type).toBe('result');
    expect(result.id).toBe('scad-overlap-1');
    expect(result.collisions).toHaveLength(1);
    expect(result.collisions[0].a).toBe('cube-a');
    expect(result.collisions[0].b).toBe('cube-b');
    expect(result.collisions[0].bbox).toHaveLength(6);
    expect(result.indeterminate).toHaveLength(0);
  });

  it('reports no collision between two non-overlapping SCAD meshes', async () => {
    const workerModule = await import(
      '../../src/lib/collision/worker.ts?test=scad-no-overlap'
    );
    void workerModule;

    const handler = (globalThis as any).onmessage;
    expect(handler).toBeDefined();

    // Two 5mm cubes: A at origin, B at (100,0,0) → 95mm gap, no overlap
    const checkMsg = {
      data: {
        type: 'check',
        id: 'scad-no-overlap-1',
        pairs: [
          makePair(
            'small-a', '/models/no-overlap-a.stl', [0, 0, 0],
            'small-b', '/models/no-overlap-b.stl', [100, 0, 0],
          ),
        ],
      },
    } as MessageEvent;

    handler(checkMsg);

    await vi.waitFor(
      () => {
        expect(postedMessages.length).toBeGreaterThanOrEqual(1);
      },
      { timeout: 5_000 },
    );

    const result = postedMessages[postedMessages.length - 1] as WorkerResult;
    expect(result.type).toBe('result');
    expect(result.id).toBe('scad-no-overlap-1');
    expect(result.collisions).toHaveLength(0);
    expect(result.indeterminate).toHaveLength(0);
  });
});
