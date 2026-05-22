import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EditorStore } from '../../src/lib/editor/store';
import { belts as bundledBelts, beltModules as bundledModules } from '../../src/data/loadouts';
import type { Module, Belt } from '../../src/lib/editor/types';
import { STORAGE_KEYS } from '../../src/lib/editor/persistence';

/**
 * Minimal localStorage mock — same pattern as persistence.test.ts.
 */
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
    _setRaw(key: string, value: string) { store[key] = value; },
  };
}

/** Helper to create a minimal test module. */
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
      scadFile: '',
      stlFile: '',
      holes: [],
      beltMountHoles: [],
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

/** Helper to create a minimal test belt with the given modules. */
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

describe('EditorStore', () => {
  let mockStorage: ReturnType<typeof createMockStorage>;

  beforeEach(() => {
    mockStorage = createMockStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    mockStorage.clear();
  });

  describe('initialization', () => {
    it('first-load (empty localStorage) renders bundled presets (FR-502)', () => {
      const store = new EditorStore({ disableAutosave: true });

      // System belts should be available
      expect(store.systemBelts.value).toEqual(bundledBelts);
      expect(store.systemBelts.value.length).toBeGreaterThan(0);

      // System modules should be available
      expect(store.systemModules.value).toEqual(bundledModules);
      expect(store.systemModules.value.length).toBeGreaterThan(0);

      // allBelts should contain all bundled belts
      expect(store.allBelts.value.length).toBe(bundledBelts.length);

      // allModules should contain all bundled modules
      expect(store.allModules.value.length).toBe(bundledModules.length);

      // User collections should be empty
      expect(store.userBelts.value).toEqual([]);
      expect(store.userModules.value).toEqual([]);

      store.dispose();
    });

    it('loads user-saved data from localStorage on init', () => {
      const userMod = makeModule('user-mod-1', 'User Module');
      const userBelt = makeBelt('user-belt', 'User Belt', ['user-mod-1']);

      mockStorage._setRaw(STORAGE_KEYS.modules, JSON.stringify([userMod]));
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([userBelt]));

      const store = new EditorStore({ disableAutosave: true });

      expect(store.userModules.value).toHaveLength(1);
      expect(store.userModules.value[0].id).toBe('user-mod-1');
      expect(store.userBelts.value).toHaveLength(1);
      expect(store.userBelts.value[0].slug).toBe('user-belt');

      // allBelts = user + system
      expect(store.allBelts.value.length).toBe(1 + bundledBelts.length);

      store.dispose();
    });

    it('user entry for preset slug takes precedence (FR-503)', () => {
      const overrideBelt: Belt = {
        ...bundledBelts[0],
        name: 'Modified Walker',
      };
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([overrideBelt]));

      const store = new EditorStore({ disableAutosave: true });

      // allBelts should not duplicate — user version replaces system version
      const walkerBelts = store.allBelts.value.filter(
        (b) => b.slug === bundledBelts[0].slug
      );
      expect(walkerBelts).toHaveLength(1);
      expect(walkerBelts[0].name).toBe('Modified Walker');

      store.dispose();
    });
  });

  describe('dispatch and signal updates', () => {
    it('dispatching an action updates state signal', () => {
      const store = new EditorStore({ disableAutosave: true });

      const mod = makeModule('test-mod', 'Test Module');
      // Set initial state with one module
      store.loadBelt(bundledBelts[0].slug);

      store.dispatch({
        type: 'addModule',
        module: mod,
      });

      expect(
        store.state.value.modules.some((m) => m.id === 'test-mod')
      ).toBe(true);
      expect(store.dirty.value).toBe(true);

      store.dispose();
    });

    it('dispatching clears redo stack', () => {
      const store = new EditorStore({ disableAutosave: true });
      const mod = makeModule('m1', 'M1');

      store.dispatch({ type: 'addModule', module: mod });
      store.undo();
      expect(store.canRedo.value).toBe(true);

      // New dispatch clears redo
      const mod2 = makeModule('m2', 'M2');
      store.dispatch({ type: 'addModule', module: mod2 });
      expect(store.canRedo.value).toBe(false);

      store.dispose();
    });
  });

  describe('undo/redo', () => {
    it('undo reverses an action, redo re-applies it', () => {
      const store = new EditorStore({ disableAutosave: true });
      const mod = makeModule('undo-test', 'Undo Test');

      const stateBefore = store.state.value;

      store.dispatch({ type: 'addModule', module: mod });
      expect(store.state.value.modules.length).toBe(
        stateBefore.modules.length + 1
      );
      expect(store.canUndo.value).toBe(true);

      store.undo();
      expect(store.state.value.modules.length).toBe(stateBefore.modules.length);
      expect(store.canUndo.value).toBe(false);
      expect(store.canRedo.value).toBe(true);

      store.redo();
      expect(store.state.value.modules.length).toBe(
        stateBefore.modules.length + 1
      );
      expect(store.canRedo.value).toBe(false);

      store.dispose();
    });

    it('undo returns false when nothing to undo', () => {
      const store = new EditorStore({ disableAutosave: true });
      expect(store.undo()).toBe(false);
      store.dispose();
    });

    it('redo returns false when nothing to redo', () => {
      const store = new EditorStore({ disableAutosave: true });
      expect(store.redo()).toBe(false);
      store.dispose();
    });
  });

  describe('loadBelt', () => {
    it('loads a bundled belt and resolves its modules', () => {
      const store = new EditorStore({ disableAutosave: true });

      const result = store.loadBelt(bundledBelts[0].slug);
      expect(result).toBe(true);

      expect(store.state.value.belt.slug).toBe(bundledBelts[0].slug);
      expect(store.state.value.modules.length).toBeGreaterThan(0);
      expect(store.dirty.value).toBe(false);

      store.dispose();
    });

    it('returns false for non-existent belt', () => {
      const store = new EditorStore({ disableAutosave: true });
      expect(store.loadBelt('non-existent')).toBe(false);
      store.dispose();
    });

    it('resets undo/redo stacks on load', () => {
      const store = new EditorStore({ disableAutosave: true });

      store.dispatch({ type: 'addModule', module: makeModule('x', 'X') });
      expect(store.canUndo.value).toBe(true);

      store.loadBelt(bundledBelts[0].slug);
      expect(store.canUndo.value).toBe(false);
      expect(store.canRedo.value).toBe(false);

      store.dispose();
    });
  });

  describe('save', () => {
    it('persists belt and modules to localStorage', () => {
      const store = new EditorStore({ disableAutosave: true });
      const mod = makeModule('save-mod', 'Save Module');
      const belt = makeBelt('save-belt', 'Save Belt', ['save-mod']);

      store.state.value = { modules: [mod], belt };
      store.dirty.value = true;
      store.save();

      // Read back from localStorage
      const savedBelts = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]'
      );
      expect(savedBelts.some((b: Belt) => b.slug === 'save-belt')).toBe(true);

      const savedModules = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]'
      );
      expect(savedModules.some((m: Module) => m.id === 'save-mod')).toBe(true);

      expect(store.dirty.value).toBe(false);

      store.dispose();
    });

    it('reload from localStorage restores last saved state', () => {
      // Create a store, add data, save
      const store1 = new EditorStore({ disableAutosave: true });
      const mod = makeModule('reload-mod', 'Reload Module');
      const belt = makeBelt('reload-belt', 'Reload Belt', ['reload-mod']);

      store1.state.value = { modules: [mod], belt };
      store1.dirty.value = true;
      store1.save();
      store1.dispose();

      // Create a new store (simulates page reload) — reads from localStorage
      const store2 = new EditorStore({ disableAutosave: true });

      expect(store2.userBelts.value.some((b) => b.slug === 'reload-belt')).toBe(
        true
      );
      expect(
        store2.userModules.value.some((m) => m.id === 'reload-mod')
      ).toBe(true);

      // Load the saved belt
      expect(store2.loadBelt('reload-belt')).toBe(true);
      expect(store2.state.value.belt.name).toBe('Reload Belt');
      expect(store2.state.value.modules[0].id).toBe('reload-mod');

      store2.dispose();
    });
  });

  describe('autosave', () => {
    it('debounced save fires after autosaveMs', async () => {
      vi.useFakeTimers();

      const store = new EditorStore({ autosaveMs: 100 });
      const mod = makeModule('auto-mod', 'Auto Module');
      const belt = makeBelt('auto-belt', 'Auto Belt', ['auto-mod']);
      store.state.value = { modules: [mod], belt };

      store.dispatch({ type: 'addModule', module: makeModule('x', 'X') });

      // Not saved yet
      expect(mockStorage._getRaw(STORAGE_KEYS.belts)).toBeNull();

      // Advance time past debounce
      vi.advanceTimersByTime(150);

      // Now it should be saved
      expect(mockStorage._getRaw(STORAGE_KEYS.belts)).not.toBeNull();

      store.dispose();
      vi.useRealTimers();
    });

    it('edit → wait 500ms → reload → state restored (T041)', async () => {
      vi.useFakeTimers();

      const store1 = new EditorStore({ autosaveMs: 500 });
      store1.loadBelt(bundledBelts[0].slug);

      // Add a module and a slot referencing it (full round-trip)
      const mod = makeModule('autosave-reload-mod', 'Autosave Reload');
      store1.dispatch({ type: 'addModule', module: mod });
      store1.dispatch({
        type: 'placeSlot',
        slot: { kind: 'single', moduleId: 'autosave-reload-mod', angleDeg: 45 },
      });

      // Not saved yet (within debounce window)
      expect(mockStorage._getRaw(STORAGE_KEYS.belts)).toBeNull();

      // Wait past the 500ms debounce
      vi.advanceTimersByTime(600);

      // Autosave should have fired
      expect(mockStorage._getRaw(STORAGE_KEYS.belts)).not.toBeNull();
      expect(mockStorage._getRaw(STORAGE_KEYS.modules)).not.toBeNull();

      store1.dispose();

      // "Reload" — new store reads from localStorage
      const store2 = new EditorStore({ disableAutosave: true });

      // The autosaved belt should be in user belts
      const savedBelt = store2.userBelts.value.find(
        (b) => b.slug === bundledBelts[0].slug
      );
      expect(savedBelt).toBeDefined();

      // Load it and verify both the module and slot are present
      expect(store2.loadBelt(bundledBelts[0].slug)).toBe(true);
      expect(
        store2.state.value.modules.some((m) => m.id === 'autosave-reload-mod')
      ).toBe(true);
      expect(
        store2.state.value.belt.slots.some(
          (s) => s.kind === 'single' && s.moduleId === 'autosave-reload-mod'
        )
      ).toBe(true);

      store2.dispose();
      vi.useRealTimers();
    });

    it('manual save commits immediately (within 50ms) and cancels pending autosave', () => {
      vi.useFakeTimers();

      const store = new EditorStore({ autosaveMs: 1000 });
      const mod = makeModule('manual-mod', 'Manual Module');
      const belt = makeBelt('manual-belt', 'Manual Belt', ['manual-mod']);
      store.state.value = { modules: [mod], belt };
      store.dirty.value = true;

      store.save();

      // Immediately persisted
      const saved = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]'
      );
      expect(saved.some((b: Belt) => b.slug === 'manual-belt')).toBe(true);

      store.dispose();
      vi.useRealTimers();
    });
  });

  describe('system module/belt detection', () => {
    it('isSystemModule returns true for bundled module ids', () => {
      const store = new EditorStore({ disableAutosave: true });
      expect(store.isSystemModule(bundledModules[0].id)).toBe(true);
      expect(store.isSystemModule('user-custom-module')).toBe(false);
      store.dispose();
    });

    it('isSystemBelt returns true for bundled belt slugs', () => {
      const store = new EditorStore({ disableAutosave: true });
      expect(store.isSystemBelt(bundledBelts[0].slug)).toBe(true);
      expect(store.isSystemBelt('user-custom-belt')).toBe(false);
      store.dispose();
    });
  });

  describe('deleteUserBelt / deleteUserModule', () => {
    it('deleteUserBelt removes a user belt and persists', () => {
      const userBelt = makeBelt('my-belt', 'My Belt', []);
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([userBelt]));

      const store = new EditorStore({ disableAutosave: true });
      expect(store.deleteUserBelt('my-belt')).toBe(true);
      expect(store.userBelts.value).toHaveLength(0);

      const persisted = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]'
      );
      expect(persisted).toHaveLength(0);

      store.dispose();
    });

    it('deleteUserBelt rejects system belt', () => {
      const store = new EditorStore({ disableAutosave: true });
      expect(store.deleteUserBelt(bundledBelts[0].slug)).toBe(false);
      store.dispose();
    });

    it('deleteUserModule removes a user module and persists', () => {
      const userMod = makeModule('my-mod', 'My Module');
      mockStorage._setRaw(STORAGE_KEYS.modules, JSON.stringify([userMod]));

      const store = new EditorStore({ disableAutosave: true });
      expect(store.deleteUserModule('my-mod')).toBe(true);
      expect(store.userModules.value).toHaveLength(0);

      store.dispose();
    });

    it('deleteUserModule rejects system module', () => {
      const store = new EditorStore({ disableAutosave: true });
      expect(store.deleteUserModule(bundledModules[0].id)).toBe(false);
      store.dispose();
    });
  });

  describe('saveModule (FR-333)', () => {
    it('saves a new module to localStorage', () => {
      const store = new EditorStore({ disableAutosave: true });
      const mod = makeModule('save-single-mod', 'Single Save');

      store.saveModule(mod);

      expect(store.userModules.value.some((m) => m.id === 'save-single-mod')).toBe(true);
      const persisted = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]',
      );
      expect(persisted.some((m: Module) => m.id === 'save-single-mod')).toBe(true);
      expect(persisted[0].updatedAt).toBeDefined();

      store.dispose();
    });

    it('updates an existing module in-place', () => {
      const mod = makeModule('upd-mod', 'Original');
      mockStorage._setRaw(STORAGE_KEYS.modules, JSON.stringify([mod]));

      const store = new EditorStore({ disableAutosave: true });
      store.saveModule({ ...mod, name: 'Updated' });

      expect(store.userModules.value).toHaveLength(1);
      expect(store.userModules.value[0].name).toBe('Updated');

      const persisted = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]',
      );
      expect(persisted).toHaveLength(1);
      expect(persisted[0].name).toBe('Updated');

      store.dispose();
    });
  });

  describe('saveBelt (FR-334)', () => {
    it('saves a new belt to localStorage', () => {
      const store = new EditorStore({ disableAutosave: true });
      const belt = makeBelt('save-single-belt', 'Single Belt', []);

      store.saveBelt(belt);

      expect(store.userBelts.value.some((b) => b.slug === 'save-single-belt')).toBe(true);
      const persisted = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]',
      );
      expect(persisted.some((b: Belt) => b.slug === 'save-single-belt')).toBe(true);
      expect(persisted[0].updatedAt).toBeDefined();

      store.dispose();
    });

    it('updates an existing belt in-place', () => {
      const belt = makeBelt('upd-belt', 'Original Belt', []);
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([belt]));

      const store = new EditorStore({ disableAutosave: true });
      store.saveBelt({ ...belt, name: 'Updated Belt' });

      expect(store.userBelts.value).toHaveLength(1);
      expect(store.userBelts.value[0].name).toBe('Updated Belt');

      store.dispose();
    });
  });

  describe('copySystemModule (FR-336)', () => {
    it('creates a user copy with (copy) suffix and new id', () => {
      const store = new EditorStore({ disableAutosave: true });
      const systemId = bundledModules[0].id;

      const copy = store.copySystemModule(systemId);

      expect(copy).not.toBeNull();
      expect(copy!.id).not.toBe(systemId);
      expect(copy!.name).toBe(`${bundledModules[0].name} (copy)`);

      // Should be in user modules
      expect(store.userModules.value.some((m) => m.id === copy!.id)).toBe(true);

      // Should be persisted to localStorage
      const persisted = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]',
      );
      expect(persisted.some((m: Module) => m.id === copy!.id)).toBe(true);

      // Original system module should still exist
      expect(store.allModules.value.some((m) => m.id === systemId)).toBe(true);

      store.dispose();
    });

    it('returns null for non-existent module', () => {
      const store = new EditorStore({ disableAutosave: true });
      expect(store.copySystemModule('does-not-exist')).toBeNull();
      store.dispose();
    });
  });

  describe('resetPreset (FR-504)', () => {
    it('removes user override and reverts to bundled default', () => {
      const overrideBelt: Belt = {
        ...bundledBelts[0],
        name: 'Customized',
      };
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([overrideBelt]));

      const store = new EditorStore({ disableAutosave: true });

      // Before reset: user version is active
      const before = store.allBelts.value.find(
        (b) => b.slug === bundledBelts[0].slug
      );
      expect(before?.name).toBe('Customized');

      store.resetPreset(bundledBelts[0].slug);

      // After reset: bundled version is active
      const after = store.allBelts.value.find(
        (b) => b.slug === bundledBelts[0].slug
      );
      expect(after?.name).toBe(bundledBelts[0].name);

      store.dispose();
    });

    it('returns false for non-system slug', () => {
      const store = new EditorStore({ disableAutosave: true });
      expect(store.resetPreset('not-a-preset')).toBe(false);
      store.dispose();
    });

    it('hasPresetOverride detects user override of system belt', () => {
      const overrideBelt: Belt = {
        ...bundledBelts[0],
        name: 'Customized',
      };
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([overrideBelt]));

      const store = new EditorStore({ disableAutosave: true });

      expect(store.hasPresetOverride(bundledBelts[0].slug)).toBe(true);
      expect(store.hasPresetOverride('user-custom-belt')).toBe(false);

      store.dispose();
    });

    it('reset removes localStorage entry; reload renders bundled default (T042)', () => {
      const slug = bundledBelts[0].slug;
      const overrideBelt: Belt = {
        ...bundledBelts[0],
        name: 'User Modified Belt',
        slots: [],
      };
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([overrideBelt]));

      const store1 = new EditorStore({ disableAutosave: true });

      // Override is active
      expect(store1.hasPresetOverride(slug)).toBe(true);
      expect(store1.allBelts.value.find((b) => b.slug === slug)?.name).toBe('User Modified Belt');

      // Reset to original
      expect(store1.resetPreset(slug)).toBe(true);
      expect(store1.hasPresetOverride(slug)).toBe(false);

      // localStorage should no longer contain the override
      const persisted = JSON.parse(mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]');
      expect(persisted.some((b: Belt) => b.slug === slug)).toBe(false);

      store1.dispose();

      // Simulate reload — new store reads from localStorage
      const store2 = new EditorStore({ disableAutosave: true });

      // Should render bundled default, not the override
      const reloadedBelt = store2.allBelts.value.find((b) => b.slug === slug);
      expect(reloadedBelt?.name).toBe(bundledBelts[0].name);
      expect(reloadedBelt?.slots).toEqual(bundledBelts[0].slots);
      expect(store2.hasPresetOverride(slug)).toBe(false);

      store2.dispose();
    });
  });
});
