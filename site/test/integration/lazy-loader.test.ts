import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/**
 * Integration test for the collision lazy-loader (FR-281 / T053).
 *
 * Verifies:
 * 1. First call triggers worker instantiation (lazy load).
 * 2. Subsequent calls reuse the same worker (no second construction).
 * 3. Empty pairs return immediately without touching the worker.
 * 4. terminateWorker() allows a fresh worker on the next call.
 */

// ---------------------------------------------------------------------------
// Mock the Worker constructor so we can track instantiation and messages
// ---------------------------------------------------------------------------

class MockWorker {
  static instances: MockWorker[] = [];
  terminated = false;
  private listeners = new Map<string, Function[]>();
  lastMessage: unknown = null;

  constructor(public url: URL | string, public options?: WorkerOptions) {
    MockWorker.instances.push(this);
  }

  addEventListener(event: string, fn: Function) {
    const list = this.listeners.get(event) ?? [];
    list.push(fn);
    this.listeners.set(event, list);
  }

  removeEventListener(event: string, fn: Function) {
    const list = this.listeners.get(event) ?? [];
    this.listeners.set(event, list.filter((f) => f !== fn));
  }

  postMessage(data: unknown) {
    this.lastMessage = data;
    // Simulate async worker response
    const msg = data as { type: string; id: string; pairs: unknown[] };
    if (msg.type === 'check') {
      setTimeout(() => {
        this.emit('message', {
          data: {
            type: 'result',
            id: msg.id,
            collisions: [],
            indeterminate: [],
          },
        });
      }, 0);
    }
  }

  terminate() {
    this.terminated = true;
  }

  private emit(event: string, payload: unknown) {
    const list = this.listeners.get(event) ?? [];
    for (const fn of list) fn(payload);
  }
}

// Replace the global Worker before importing the module under test
vi.stubGlobal('Worker', MockWorker);

// Dynamic import so the mock is in place before module evaluation
const { validateCollisions, terminateWorker } = await import(
  '../../src/lib/collision/lazy-loader'
);

describe('collision lazy-loader', () => {
  beforeEach(() => {
    MockWorker.instances = [];
    // Reset module-level state by terminating any prior worker
    terminateWorker();
  });

  afterEach(() => {
    terminateWorker();
  });

  it('creates the worker on the first call (lazy load)', async () => {
    expect(MockWorker.instances).toHaveLength(0);

    const pairs = [
      {
        a: { id: 'a1', stlUrl: '/models/a.stl', transform: { translation: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } },
        b: { id: 'b1', stlUrl: '/models/b.stl', transform: { translation: [10, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } },
      },
    ];

    const result = await validateCollisions(pairs);

    // Worker was created exactly once
    expect(MockWorker.instances).toHaveLength(1);
    expect(result).toEqual({ collisions: [], indeterminate: [] });
  });

  it('reuses the same worker on subsequent calls', async () => {
    const pairs = [
      {
        a: { id: 'a1', stlUrl: '/models/a.stl', transform: { translation: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } },
        b: { id: 'b1', stlUrl: '/models/b.stl', transform: { translation: [10, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } },
      },
    ];

    await validateCollisions(pairs);
    await validateCollisions(pairs);
    await validateCollisions(pairs);

    // Still only one worker instance
    expect(MockWorker.instances).toHaveLength(1);
  });

  it('returns immediately for empty pairs without creating a worker', async () => {
    const result = await validateCollisions([]);

    expect(result).toEqual({ collisions: [], indeterminate: [] });
    expect(MockWorker.instances).toHaveLength(0);
  });

  it('sends IC-003 check message to the worker', async () => {
    const pairs = [
      {
        a: { id: 'x', stlUrl: '/models/x.stl', transform: { translation: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } },
        b: { id: 'y', stlUrl: '/models/y.stl', transform: { translation: [5, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } },
      },
    ];

    await validateCollisions(pairs);

    const worker = MockWorker.instances[0];
    const sent = worker.lastMessage as { type: string; id: string; pairs: unknown[] };
    expect(sent.type).toBe('check');
    expect(sent.id).toMatch(/^collision-/);
    expect(sent.pairs).toEqual(pairs);
  });

  it('creates a fresh worker after terminateWorker()', async () => {
    const pairs = [
      {
        a: { id: 'a1', stlUrl: '/models/a.stl', transform: { translation: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } },
        b: { id: 'b1', stlUrl: '/models/b.stl', transform: { translation: [10, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } },
      },
    ];

    await validateCollisions(pairs);
    expect(MockWorker.instances).toHaveLength(1);
    expect(MockWorker.instances[0].terminated).toBe(false);

    terminateWorker();
    // Give the terminate promise a tick to resolve
    await new Promise((r) => setTimeout(r, 0));
    expect(MockWorker.instances[0].terminated).toBe(true);

    await validateCollisions(pairs);
    expect(MockWorker.instances).toHaveLength(2);
  });
});
