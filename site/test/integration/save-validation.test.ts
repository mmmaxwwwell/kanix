import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EditorStore } from '../../src/lib/editor/store';
import type { Module, Attachment } from '../../src/lib/editor/types';
import type { AttachmentLookup } from '../../src/lib/editor/save-validation';
import { STORAGE_KEYS } from '../../src/lib/editor/persistence';

/**
 * Integration test for collision-validated save flow (FR-252, FR-253, FR-282 / T054).
 *
 * Verifies:
 * 1. First Save triggers lazy load of the collision worker.
 * 2. Subsequent Saves reuse the loaded worker (no second construction).
 * 3. "Save anyway" (skipCollisions) marks entries with validatedCollisions: false.
 * 4. Snap errors block save with clear error messages.
 * 5. Collision errors block save with clear error messages.
 */

// ---------------------------------------------------------------------------
// Mock Worker
// ---------------------------------------------------------------------------

let collisionResponse: {
  collisions: Array<{ a: string; b: string; bbox: number[] }>;
  indeterminate: string[];
} = { collisions: [], indeterminate: [] };

class MockWorker {
  static instances: MockWorker[] = [];
  terminated = false;
  private listeners = new Map<string, Function[]>();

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
    const msg = data as { type: string; id: string; pairs: unknown[] };
    if (msg.type === 'check') {
      setTimeout(() => {
        this.emit('message', {
          data: {
            type: 'result',
            id: msg.id,
            ...collisionResponse,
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

// Stub Worker globally before importing modules that use it
vi.stubGlobal('Worker', MockWorker);

// Dynamic import so mock is in place
const { terminateWorker } = await import('../../src/lib/collision/lazy-loader');

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

function createMockStorage() {
  let store: Record<string, string> = {};
  return {
    getItem(key: string): string | null { return store[key] ?? null; },
    setItem(key: string, value: string): void { store[key] = value; },
    removeItem(key: string): void { delete store[key]; },
    clear(): void { store = {}; },
    get length(): number { return Object.keys(store).length; },
    key(index: number): string | null { return Object.keys(store)[index] ?? null; },
    _getRaw(key: string): string | null { return store[key] ?? null; },
  };
}

const testAttachment: Attachment = {
  slug: 'test-att',
  name: 'Test Attachment',
  description: 'A test attachment',
  category: 'other',
  scadFile: 'scad/test.scad',
  stlFile: 'test-att.stl',
  holes: [
    { name: 'bolt_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
    { name: 'bolt_2', x: 20, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
    { name: 'bolt_3', x: 0, y: 20, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
  ],
  products: [],
};

const testAttachment2: Attachment = {
  slug: 'test-att-2',
  name: 'Test Attachment 2',
  description: 'Second test attachment',
  category: 'other',
  scadFile: 'scad/test2.scad',
  stlFile: 'test-att-2.stl',
  holes: [
    { name: 'bolt_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
    { name: 'bolt_2', x: 20, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
  ],
  products: [],
};

const attachmentRegistry = new Map<string, Attachment>([
  ['test-att', testAttachment],
  ['test-att-2', testAttachment2],
]);

const lookup: AttachmentLookup = (slug) => attachmentRegistry.get(slug);

/** Module with valid snap (holes align with mount holes at ±0.5mm). */
function makeValidModule(id: string): Module {
  return {
    id,
    name: `Module ${id}`,
    mount: {
      kind: 'plate' as const,
      slug: 'test-plate',
      name: 'Test Plate 3x2',
      grid: '3x2' as const,
      thickness: 5.3 as const,
      beltWidth: 38 as const,
      scadFile: '',
      stlFile: 'plates/test-plate.stl',
      holes: [
        { name: 'bolt_1_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_2_1', x: 20, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_3_1', x: 40, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_1_2', x: 0, y: 20, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_2_2', x: 20, y: 20, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_3_2', x: 40, y: 20, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
      ],
      beltMountHoles: [],
    },
    attachments: [
      {
        attachmentSlug: 'test-att',
        originCell: { row: 0, col: 0 },
        rotation: 0 as const,
      },
      {
        attachmentSlug: 'test-att-2',
        originCell: { row: 0, col: 1 },
        rotation: 0 as const,
      },
    ],
  };
}

/** Module where snap fails (mount holes don't align). */
function makeInvalidSnapModule(id: string): Module {
  return {
    id,
    name: `Invalid ${id}`,
    mount: {
      kind: 'plate' as const,
      slug: 'weird-plate',
      name: 'Weird Plate',
      grid: '3x2' as const,
      thickness: 5.3 as const,
      beltWidth: 38 as const,
      scadFile: '',
      stlFile: 'plates/weird.stl',
      holes: [
        // Only one hole near origin — attachment needs ≥2 aligned
        { name: 'bolt_1_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_2_1', x: 99, y: 99, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
      ],
      beltMountHoles: [],
    },
    attachments: [
      {
        attachmentSlug: 'test-att',
        originCell: { row: 0, col: 0 },
        rotation: 0 as const,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('save-validation integration (T054)', () => {
  let mockStorage: ReturnType<typeof createMockStorage>;

  beforeEach(() => {
    mockStorage = createMockStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      writable: true,
      configurable: true,
    });
    MockWorker.instances = [];
    terminateWorker();
    collisionResponse = { collisions: [], indeterminate: [] };
  });

  afterEach(() => {
    mockStorage.clear();
    terminateWorker();
  });

  it('first Save triggers lazy load of the collision worker', async () => {
    const store = new EditorStore({ disableAutosave: true });
    const mod = makeValidModule('lazy-load-test');
    store.state.value = {
      modules: [mod],
      belt: { slug: 'test-belt', name: 'Test Belt', width: 38, slots: [] },
    };
    store.dirty.value = true;

    expect(MockWorker.instances).toHaveLength(0);

    const result = await store.saveWithValidation(lookup);

    // Worker was created
    expect(MockWorker.instances).toHaveLength(1);
    expect(result.valid).toBe(true);
    expect(result.collisionsChecked).toBe(true);

    store.dispose();
  });

  it('subsequent Saves reuse the loaded worker', async () => {
    const store = new EditorStore({ disableAutosave: true });
    const mod = makeValidModule('reuse-test');
    store.state.value = {
      modules: [mod],
      belt: { slug: 'test-belt', name: 'Test Belt', width: 38, slots: [] },
    };
    store.dirty.value = true;

    await store.saveWithValidation(lookup);
    expect(MockWorker.instances).toHaveLength(1);

    // Second save
    store.dirty.value = true;
    await store.saveWithValidation(lookup);
    expect(MockWorker.instances).toHaveLength(1); // still only one worker

    store.dispose();
  });

  it('calls onLoadingCollisions callback when collision check runs', async () => {
    const store = new EditorStore({ disableAutosave: true });
    const mod = makeValidModule('loading-cb');
    store.state.value = {
      modules: [mod],
      belt: { slug: 'test-belt', name: 'Test Belt', width: 38, slots: [] },
    };
    store.dirty.value = true;

    const onLoading = vi.fn();
    await store.saveWithValidation(lookup, false, onLoading);

    expect(onLoading).toHaveBeenCalledOnce();

    store.dispose();
  });

  it('"save anyway" (skipCollisions) marks Module with validatedCollisions: false', async () => {
    const store = new EditorStore({ disableAutosave: true });
    const mod = makeValidModule('skip-test');
    store.state.value = {
      modules: [mod],
      belt: { slug: 'skip-belt', name: 'Skip Belt', width: 38, slots: [] },
    };
    store.dirty.value = true;

    const result = await store.saveWithValidation(lookup, true);

    expect(result.valid).toBe(true);
    expect(result.collisionsChecked).toBe(false);

    // Module should have validatedCollisions: false in the store state
    expect(store.state.value.modules[0].validatedCollisions).toBe(false);

    // And persisted to localStorage
    const persisted = JSON.parse(
      mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]',
    );
    expect(persisted[0].validatedCollisions).toBe(false);

    // No worker should have been created
    expect(MockWorker.instances).toHaveLength(0);

    store.dispose();
  });

  it('validated save clears validatedCollisions flag from previously skipped module', async () => {
    const store = new EditorStore({ disableAutosave: true });
    const mod = { ...makeValidModule('clear-flag'), validatedCollisions: false as const };
    store.state.value = {
      modules: [mod],
      belt: { slug: 'clear-belt', name: 'Clear Belt', width: 38, slots: [] },
    };
    store.dirty.value = true;

    const result = await store.saveWithValidation(lookup, false);

    expect(result.valid).toBe(true);
    expect(result.collisionsChecked).toBe(true);
    expect('validatedCollisions' in store.state.value.modules[0]).toBe(false);

    store.dispose();
  });

  it('snap error blocks save with clear error citing offending placement (FR-253)', async () => {
    const store = new EditorStore({ disableAutosave: true });
    const mod = makeInvalidSnapModule('snap-fail');
    store.state.value = {
      modules: [mod],
      belt: { slug: 'snap-belt', name: 'Snap Belt', width: 38, slots: [] },
    };
    store.dirty.value = true;

    const result = await store.saveWithValidation(lookup);

    expect(result.valid).toBe(false);
    expect(result.snapErrors.length).toBeGreaterThan(0);
    expect(result.snapErrors[0].attachmentSlug).toBe('test-att');
    expect(result.snapErrors[0].placementIndex).toBe(0);

    // Error message should cite the offending placement
    const msg = EditorStore.formatValidationErrors(result);
    expect(msg).toContain('test-att');
    expect(msg).toContain('bolts aligned');

    // Save should NOT have been committed — localStorage still empty
    expect(mockStorage._getRaw(STORAGE_KEYS.belts)).toBeNull();

    store.dispose();
  });

  it('collision error blocks save with error citing both placements', async () => {
    // Configure mock worker to report a collision
    collisionResponse = {
      collisions: [
        {
          a: 'collision-mod-p0',
          b: 'collision-mod-p1',
          bbox: [0, 0, 0, 10, 10, 10],
        },
      ],
      indeterminate: [],
    };

    const store = new EditorStore({ disableAutosave: true });
    const mod = makeValidModule('collision-mod');
    store.state.value = {
      modules: [mod],
      belt: { slug: 'col-belt', name: 'Col Belt', width: 38, slots: [] },
    };
    store.dirty.value = true;

    const result = await store.saveWithValidation(lookup);

    expect(result.valid).toBe(false);
    expect(result.collisionErrors.length).toBe(1);
    expect(result.collisionErrors[0].a).toContain('test-att');
    expect(result.collisionErrors[0].b).toContain('test-att-2');

    // Save should NOT have been committed
    expect(mockStorage._getRaw(STORAGE_KEYS.belts)).toBeNull();

    store.dispose();
  });

  it('module with no attachments skips validation entirely', async () => {
    const store = new EditorStore({ disableAutosave: true });
    const mod: Module = {
      id: 'empty-mod',
      name: 'Empty Module',
      mount: {
        kind: 'plate' as const,
        slug: 'empty-plate',
        name: 'Empty Plate',
        grid: '3x2' as const,
        thickness: 5.3 as const,
        beltWidth: 38 as const,
        scadFile: '',
        stlFile: '',
        holes: [],
        beltMountHoles: [],
      },
      attachments: [],
    };
    store.state.value = {
      modules: [mod],
      belt: { slug: 'empty-belt', name: 'Empty Belt', width: 38, slots: [] },
    };
    store.dirty.value = true;

    const result = await store.saveWithValidation(lookup);

    expect(result.valid).toBe(true);
    // No worker should have been created for empty module
    expect(MockWorker.instances).toHaveLength(0);

    store.dispose();
  });

  it('module with single attachment skips collision check (no pairs)', async () => {
    const store = new EditorStore({ disableAutosave: true });
    const mod: Module = {
      ...makeValidModule('single-att'),
      attachments: [
        {
          attachmentSlug: 'test-att',
          originCell: { row: 0, col: 0 },
          rotation: 0 as const,
        },
      ],
    };
    store.state.value = {
      modules: [mod],
      belt: { slug: 'single-belt', name: 'Single Belt', width: 38, slots: [] },
    };
    store.dirty.value = true;

    const result = await store.saveWithValidation(lookup);

    expect(result.valid).toBe(true);
    // No worker needed for single attachment
    expect(MockWorker.instances).toHaveLength(0);

    store.dispose();
  });
});
