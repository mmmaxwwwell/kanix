import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Unit test for collision worker timeout (FR-285 / T056).
 *
 * Verifies:
 * 1. A pair whose STL fetch takes longer than 5s times out.
 * 2. The timed-out pair appears in `indeterminate`.
 * 3. Non-slow pairs still report normally alongside timed-out ones.
 */

// ---------------------------------------------------------------------------
// Mock Three.js + three-mesh-bvh + STLLoader before importing the worker
// ---------------------------------------------------------------------------

// Minimal BufferGeometry mock
class MockBufferGeometry {
  getAttribute() {
    return {
      count: 3,
      array: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      itemSize: 3,
    };
  }
}

// Minimal Box3 mock
class MockBox3 {
  min = { x: 0, y: 0, z: 0 };
  max = { x: 1, y: 1, z: 1 };
  setFromBufferAttribute() { return this; }
  applyMatrix4() { return this; }
  intersect() { return this; }
}

// Minimal Matrix4 mock
class MockMatrix4 {
  compose() { return this; }
  clone() { return new MockMatrix4(); }
  invert() { return this; }
  multiply() { return this; }
}

class MockVector3 {
  constructor(public x = 0, public y = 0, public z = 0) {}
}

class MockEuler {
  constructor(public x = 0, public y = 0, public z = 0, public order = 'XYZ') {}
}

class MockQuaternion {
  setFromEuler() { return this; }
}

vi.mock('three', () => ({
  BufferGeometry: MockBufferGeometry,
  Box3: MockBox3,
  Matrix4: MockMatrix4,
  Vector3: MockVector3,
  Euler: MockEuler,
  Quaternion: MockQuaternion,
}));

vi.mock('three/addons/loaders/STLLoader.js', () => ({
  STLLoader: class {
    parse() { return new MockBufferGeometry(); }
  },
}));

vi.mock('three-mesh-bvh', () => ({
  MeshBVH: class {
    intersectsGeometry() { return false; }
  },
}));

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
// Helpers
// ---------------------------------------------------------------------------

function makePair(aId: string, bId: string) {
  return {
    a: {
      id: aId,
      stlUrl: `/models/${aId}.stl`,
      transform: {
        translation: [0, 0, 0] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
      },
    },
    b: {
      id: bId,
      stlUrl: `/models/${bId}.stl`,
      transform: {
        translation: [5, 0, 0] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
      },
    },
  };
}

describe('FR-285 — worker per-pair 5s timeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    postedMessages.length = 0;
    // Reset module state by clearing the fetch mock
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('marks a pair as indeterminate when STL fetch exceeds 5s', async () => {
    // Mock fetch to never resolve (simulating a slow geometry fetch)
    const neverResolve = new Promise<Response>(() => {});
    vi.stubGlobal('fetch', vi.fn(() => neverResolve));

    // Dynamically import worker to pick up the mocked globals.
    // Use a cache-busting query so each test gets a fresh module instance.
    const workerModule = await import(
      '../../src/lib/collision/worker.ts?test=timeout-slow'
    );
    // Trigger the void import to ensure onmessage is registered
    void workerModule;

    const handler = (globalThis as any).onmessage;
    expect(handler).toBeDefined();

    // Send a check message with one pair
    handler({
      data: {
        type: 'check',
        id: 'req-1',
        pairs: [makePair('slow-a', 'slow-b')],
      },
    } as MessageEvent);

    // Advance timers past the 5s timeout
    await vi.advanceTimersByTimeAsync(5_001);

    // The worker should have posted a result with the pair in indeterminate
    expect(postedMessages.length).toBeGreaterThanOrEqual(1);
    const result = postedMessages[postedMessages.length - 1] as {
      type: string;
      id: string;
      collisions: unknown[];
      indeterminate: string[];
    };
    expect(result.type).toBe('result');
    expect(result.id).toBe('req-1');
    expect(result.collisions).toEqual([]);
    expect(result.indeterminate).toContain('slow-a:slow-b');
  });

  it('reports fast pairs normally while slow pairs go to indeterminate', async () => {
    // fetch resolves instantly for "fast" STLs, never for "slow" ones
    const stlBuffer = new ArrayBuffer(0);
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (typeof url === 'string' && url.includes('slow')) {
          return new Promise<Response>(() => {}); // never resolves
        }
        return Promise.resolve(
          new Response(stlBuffer, { status: 200 }),
        );
      }),
    );

    const workerModule = await import(
      '../../src/lib/collision/worker.ts?test=timeout-mixed'
    );
    void workerModule;

    const handler = (globalThis as any).onmessage;
    expect(handler).toBeDefined();

    handler({
      data: {
        type: 'check',
        id: 'req-2',
        pairs: [
          makePair('fast-a', 'fast-b'),
          makePair('slow-a', 'slow-b'),
        ],
      },
    } as MessageEvent);

    // Advance past the 5s timeout
    await vi.advanceTimersByTimeAsync(5_001);

    expect(postedMessages.length).toBeGreaterThanOrEqual(1);
    const result = postedMessages[postedMessages.length - 1] as {
      type: string;
      id: string;
      collisions: unknown[];
      indeterminate: string[];
    };
    expect(result.type).toBe('result');
    expect(result.id).toBe('req-2');
    // The slow pair should be indeterminate
    expect(result.indeterminate).toContain('slow-a:slow-b');
    // The fast pair should NOT be indeterminate (it resolved normally)
    expect(result.indeterminate).not.toContain('fast-a:fast-b');
  });
});
