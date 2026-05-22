import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EditorStore } from '../../src/lib/editor/store';
import { createConfirmState, type ConfirmRequest, type DestructiveOp } from '../../src/lib/editor/confirm';
import { belts as bundledBelts, beltModules as bundledModules } from '../../src/data/loadouts';
import type { Module, Belt } from '../../src/lib/editor/types';
import { STORAGE_KEYS } from '../../src/lib/editor/persistence';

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
    attachments: [],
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

describe('Destructive operation confirmations (FR-803, T044)', () => {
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

  describe('createConfirmState', () => {
    it('starts with no pending request', () => {
      const cs = createConfirmState();
      expect(cs.pending.value).toBeNull();
    });

    it('requestConfirm sets pending', () => {
      const cs = createConfirmState();
      cs.requestConfirm({
        op: 'reset',
        title: 'Reset',
        message: 'Are you sure?',
        execute: () => {},
      });
      expect(cs.pending.value).not.toBeNull();
      expect(cs.pending.value!.op).toBe('reset');
    });

    it('cancel clears pending without executing', () => {
      let executed = false;
      const cs = createConfirmState();
      cs.requestConfirm({
        op: 'delete',
        title: 'Delete',
        message: 'Are you sure?',
        execute: () => { executed = true; },
      });

      cs.cancel();

      expect(cs.pending.value).toBeNull();
      expect(executed).toBe(false);
    });

    it('confirm executes the action and clears pending', () => {
      let executed = false;
      const cs = createConfirmState();
      cs.requestConfirm({
        op: 'save',
        title: 'Save',
        message: 'Are you sure?',
        execute: () => { executed = true; },
      });

      cs.confirm();

      expect(cs.pending.value).toBeNull();
      expect(executed).toBe(true);
    });

    it('confirm is a no-op when nothing is pending', () => {
      const cs = createConfirmState();
      // Should not throw
      cs.confirm();
      expect(cs.pending.value).toBeNull();
    });
  });

  describe('Reset to Original — confirm commits, cancel preserves', () => {
    it('cancel preserves user override', () => {
      const slug = bundledBelts[0].slug;
      const overrideBelt: Belt = { ...bundledBelts[0], name: 'Custom' };
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([overrideBelt]));

      const store = new EditorStore({ disableAutosave: true });
      const cs = createConfirmState();

      cs.requestConfirm({
        op: 'reset',
        title: 'Reset to Original',
        message: `Reset "${slug}" to bundled default?`,
        execute: () => store.resetPreset(slug),
      });

      expect(cs.pending.value).not.toBeNull();
      cs.cancel();

      // State should be unchanged — user override still present
      expect(store.hasPresetOverride(slug)).toBe(true);
      expect(store.allBelts.value.find((b) => b.slug === slug)?.name).toBe('Custom');

      store.dispose();
    });

    it('confirm resets to bundled default', () => {
      const slug = bundledBelts[0].slug;
      const overrideBelt: Belt = { ...bundledBelts[0], name: 'Custom' };
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([overrideBelt]));

      const store = new EditorStore({ disableAutosave: true });
      const cs = createConfirmState();

      cs.requestConfirm({
        op: 'reset',
        title: 'Reset to Original',
        message: `Reset "${slug}" to bundled default?`,
        execute: () => store.resetPreset(slug),
      });

      cs.confirm();

      expect(store.hasPresetOverride(slug)).toBe(false);
      expect(store.allBelts.value.find((b) => b.slug === slug)?.name).toBe(bundledBelts[0].name);

      store.dispose();
    });
  });

  describe('Save — confirm commits, cancel preserves', () => {
    it('cancel preserves dirty state (does not save)', () => {
      const store = new EditorStore({ disableAutosave: true });
      const mod = makeModule('save-test', 'Save Test');
      const belt = makeBelt('save-belt', 'Save Belt', ['save-test']);
      store.state.value = { modules: [mod], belt };
      store.dirty.value = true;

      const cs = createConfirmState();
      cs.requestConfirm({
        op: 'save',
        title: 'Save',
        message: 'Save current belt to localStorage?',
        execute: () => store.save(),
      });

      cs.cancel();

      // Nothing saved
      expect(mockStorage._getRaw(STORAGE_KEYS.belts)).toBeNull();
      expect(store.dirty.value).toBe(true);

      store.dispose();
    });

    it('confirm persists to localStorage', () => {
      const store = new EditorStore({ disableAutosave: true });
      const mod = makeModule('save-test', 'Save Test');
      const belt = makeBelt('save-belt', 'Save Belt', ['save-test']);
      store.state.value = { modules: [mod], belt };
      store.dirty.value = true;

      const cs = createConfirmState();
      cs.requestConfirm({
        op: 'save',
        title: 'Save',
        message: 'Save current belt to localStorage?',
        execute: () => store.save(),
      });

      cs.confirm();

      const saved = JSON.parse(mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]');
      expect(saved.some((b: Belt) => b.slug === 'save-belt')).toBe(true);
      expect(store.dirty.value).toBe(false);

      store.dispose();
    });
  });

  describe('Delete — confirm commits, cancel preserves', () => {
    it('cancel preserves the belt', () => {
      const userBelt = makeBelt('del-belt', 'Delete Me', []);
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([userBelt]));

      const store = new EditorStore({ disableAutosave: true });
      const cs = createConfirmState();

      cs.requestConfirm({
        op: 'delete',
        title: 'Delete Belt',
        message: 'Delete "del-belt"?',
        execute: () => store.deleteUserBelt('del-belt'),
      });

      cs.cancel();

      expect(store.userBelts.value).toHaveLength(1);
      expect(store.userBelts.value[0].slug).toBe('del-belt');

      store.dispose();
    });

    it('confirm removes the belt', () => {
      const userBelt = makeBelt('del-belt', 'Delete Me', []);
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([userBelt]));

      const store = new EditorStore({ disableAutosave: true });
      const cs = createConfirmState();

      cs.requestConfirm({
        op: 'delete',
        title: 'Delete Belt',
        message: 'Delete "del-belt"?',
        execute: () => store.deleteUserBelt('del-belt'),
      });

      cs.confirm();

      expect(store.userBelts.value).toHaveLength(0);
      const persisted = JSON.parse(mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]');
      expect(persisted).toHaveLength(0);

      store.dispose();
    });

    it('cancel preserves the module', () => {
      const userMod = makeModule('del-mod', 'Delete Me');
      mockStorage._setRaw(STORAGE_KEYS.modules, JSON.stringify([userMod]));

      const store = new EditorStore({ disableAutosave: true });
      const cs = createConfirmState();

      cs.requestConfirm({
        op: 'delete',
        title: 'Delete Module',
        message: 'Delete "del-mod"?',
        execute: () => store.deleteUserModule('del-mod'),
      });

      cs.cancel();

      expect(store.userModules.value).toHaveLength(1);

      store.dispose();
    });

    it('confirm removes the module', () => {
      const userMod = makeModule('del-mod', 'Delete Me');
      mockStorage._setRaw(STORAGE_KEYS.modules, JSON.stringify([userMod]));

      const store = new EditorStore({ disableAutosave: true });
      const cs = createConfirmState();

      cs.requestConfirm({
        op: 'delete',
        title: 'Delete Module',
        message: 'Delete "del-mod"?',
        execute: () => store.deleteUserModule('del-mod'),
      });

      cs.confirm();

      expect(store.userModules.value).toHaveLength(0);

      store.dispose();
    });
  });

  describe('Clear localStorage — confirm commits, cancel preserves', () => {
    it('cancel preserves all data', () => {
      const userMod = makeModule('keep-mod', 'Keep Me');
      const userBelt = makeBelt('keep-belt', 'Keep Belt', ['keep-mod']);
      mockStorage._setRaw(STORAGE_KEYS.modules, JSON.stringify([userMod]));
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([userBelt]));

      const store = new EditorStore({ disableAutosave: true });
      const cs = createConfirmState();

      cs.requestConfirm({
        op: 'clearAll',
        title: 'Clear All Data',
        message: 'Remove all saved belts and modules?',
        execute: () => store.clearAll(),
      });

      cs.cancel();

      expect(store.userModules.value).toHaveLength(1);
      expect(store.userBelts.value).toHaveLength(1);
      expect(mockStorage._getRaw(STORAGE_KEYS.modules)).not.toBeNull();
      expect(mockStorage._getRaw(STORAGE_KEYS.belts)).not.toBeNull();

      store.dispose();
    });

    it('confirm removes all user data from localStorage', () => {
      const userMod = makeModule('clear-mod', 'Clear Me');
      const userBelt = makeBelt('clear-belt', 'Clear Belt', ['clear-mod']);
      mockStorage._setRaw(STORAGE_KEYS.modules, JSON.stringify([userMod]));
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([userBelt]));

      const store = new EditorStore({ disableAutosave: true });

      // Verify data loaded
      expect(store.userModules.value).toHaveLength(1);
      expect(store.userBelts.value).toHaveLength(1);

      const cs = createConfirmState();
      cs.requestConfirm({
        op: 'clearAll',
        title: 'Clear All Data',
        message: 'Remove all saved belts and modules?',
        execute: () => store.clearAll(),
      });

      cs.confirm();

      expect(store.userModules.value).toHaveLength(0);
      expect(store.userBelts.value).toHaveLength(0);
      expect(mockStorage._getRaw(STORAGE_KEYS.modules)).toBeNull();
      expect(mockStorage._getRaw(STORAGE_KEYS.belts)).toBeNull();

      // System/bundled data should still be accessible
      expect(store.allBelts.value.length).toBe(bundledBelts.length);
      expect(store.allModules.value.length).toBe(bundledModules.length);

      store.dispose();
    });
  });

  describe('Import — confirm commits, cancel preserves', () => {
    it('cancel preserves existing state (no import)', () => {
      const store = new EditorStore({ disableAutosave: true });
      const importedBelt = makeBelt('imported-belt', 'Imported', []);

      const cs = createConfirmState();
      cs.requestConfirm({
        op: 'import',
        title: 'Import Belt',
        message: 'Import "Imported" belt?',
        execute: () => store.saveBelt(importedBelt),
      });

      cs.cancel();

      expect(store.userBelts.value).toHaveLength(0);

      store.dispose();
    });

    it('confirm adds imported belt to library', () => {
      const store = new EditorStore({ disableAutosave: true });
      const importedBelt = makeBelt('imported-belt', 'Imported', []);

      const cs = createConfirmState();
      cs.requestConfirm({
        op: 'import',
        title: 'Import Belt',
        message: 'Import "Imported" belt?',
        execute: () => store.saveBelt(importedBelt),
      });

      cs.confirm();

      expect(store.userBelts.value).toHaveLength(1);
      expect(store.userBelts.value[0].slug).toBe('imported-belt');

      store.dispose();
    });
  });

  describe('destructive operations do NOT push to undo stack', () => {
    it('resetPreset does not push to undo stack', () => {
      const slug = bundledBelts[0].slug;
      const overrideBelt: Belt = { ...bundledBelts[0], name: 'Custom' };
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([overrideBelt]));

      const store = new EditorStore({ disableAutosave: true });

      // Load the belt so resetPreset will trigger a reload
      store.loadBelt(slug);

      // Dispatch one action to have an undo entry
      store.dispatch({ type: 'addModule', module: makeModule('m1', 'M1') });
      expect(store.canUndo.value).toBe(true);

      // resetPreset calls loadBelt internally, which clears stacks.
      // Critically, resetPreset itself does NOT push to the undo stack.
      store.resetPreset(slug);

      // After reset, undo/redo are cleared (loadBelt resets them)
      expect(store.canUndo.value).toBe(false);
      expect(store.canRedo.value).toBe(false);

      store.dispose();
    });

    it('save does not push to undo stack', () => {
      const store = new EditorStore({ disableAutosave: true });
      store.dispatch({ type: 'addModule', module: makeModule('m1', 'M1') });

      const undoBefore = store.canUndo.value;
      store.save();

      // save should not add to undo stack — undo count unchanged
      expect(store.canUndo.value).toBe(undoBefore);

      store.dispose();
    });

    it('deleteUserBelt does not push to undo stack', () => {
      const userBelt = makeBelt('del-belt', 'Del', []);
      mockStorage._setRaw(STORAGE_KEYS.belts, JSON.stringify([userBelt]));

      const store = new EditorStore({ disableAutosave: true });
      store.deleteUserBelt('del-belt');

      expect(store.canUndo.value).toBe(false);

      store.dispose();
    });

    it('clearAll does not push to undo stack', () => {
      const store = new EditorStore({ disableAutosave: true });
      store.dispatch({ type: 'addModule', module: makeModule('m1', 'M1') });
      expect(store.canUndo.value).toBe(true);

      store.clearAll();

      expect(store.canUndo.value).toBe(false);
      expect(store.canRedo.value).toBe(false);

      store.dispose();
    });
  });
});
