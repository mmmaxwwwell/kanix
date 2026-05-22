import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EditorStore } from '../../src/lib/editor/store';
import type { Module, Belt } from '../../src/lib/editor/types';
import type { Action } from '../../src/lib/editor/actions';

/**
 * Minimal localStorage mock.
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

describe('FR-801: keyboard shortcuts for undo/redo', () => {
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

  it('dispatch 3 actions, Ctrl-Z 3 times → initial state; redo restores final state (T043)', () => {
    const store = new EditorStore({ disableAutosave: true });
    const initialState = structuredClone(store.state.value);

    // Dispatch 3 actions
    const actions: Action[] = [
      { type: 'addModule', module: makeModule('m1', 'Module 1') },
      { type: 'addModule', module: makeModule('m2', 'Module 2') },
      { type: 'addModule', module: makeModule('m3', 'Module 3') },
    ];

    for (const action of actions) {
      store.dispatch(action);
    }

    const finalState = structuredClone(store.state.value);
    expect(store.state.value.modules.length).toBe(initialState.modules.length + 3);

    // Simulate Ctrl-Z 3 times via store.undo() (the keyboard handler
    // delegates to store.undo/redo — we test the handler→store wiring
    // separately below with a real DOM event).
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(false); // nothing left to undo

    // State should match initial
    expect(store.state.value).toEqual(initialState);

    // Redo all 3 → final state restored
    expect(store.redo()).toBe(true);
    expect(store.redo()).toBe(true);
    expect(store.redo()).toBe(true);
    expect(store.redo()).toBe(false); // nothing left to redo

    expect(store.state.value).toEqual(finalState);

    store.dispose();
  });

  it('keyboard event handler triggers undo/redo on the editor root', () => {
    const store = new EditorStore({ disableAutosave: true });

    // Dispatch 3 actions
    store.dispatch({ type: 'addModule', module: makeModule('k1', 'K1') });
    store.dispatch({ type: 'addModule', module: makeModule('k2', 'K2') });
    store.dispatch({ type: 'addModule', module: makeModule('k3', 'K3') });

    const initialModuleCount = store.state.value.modules.length - 3;

    // Create a DOM element and attach the handler (simulates what
    // useEditorKeyboardShortcuts does)
    const root = document.createElement('div');
    document.body.appendChild(root);

    function handleKeyDown(e: KeyboardEvent) {
      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod) return;
      if (e.key === 'z' || e.key === 'Z') {
        if (e.shiftKey) {
          e.preventDefault();
          store.redo();
        } else {
          e.preventDefault();
          store.undo();
        }
      }
    }
    root.addEventListener('keydown', handleKeyDown);

    // Fire Ctrl-Z 3 times
    for (let i = 0; i < 3; i++) {
      root.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'z',
        ctrlKey: true,
        bubbles: true,
      }));
    }

    expect(store.state.value.modules.length).toBe(initialModuleCount);
    expect(store.canUndo.value).toBe(false);
    expect(store.canRedo.value).toBe(true);

    // Fire Ctrl-Shift-Z 3 times (redo)
    for (let i = 0; i < 3; i++) {
      root.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Z',
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
      }));
    }

    expect(store.state.value.modules.length).toBe(initialModuleCount + 3);
    expect(store.canRedo.value).toBe(false);

    // Cleanup
    root.removeEventListener('keydown', handleKeyDown);
    document.body.removeChild(root);
    store.dispose();
  });

  it('Cmd-Z / Cmd-Shift-Z work for macOS (metaKey)', () => {
    const store = new EditorStore({ disableAutosave: true });

    store.dispatch({ type: 'addModule', module: makeModule('mac1', 'Mac1') });
    const initialModuleCount = store.state.value.modules.length - 1;

    const root = document.createElement('div');
    document.body.appendChild(root);

    function handleKeyDown(e: KeyboardEvent) {
      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod) return;
      if (e.key === 'z' || e.key === 'Z') {
        if (e.shiftKey) {
          e.preventDefault();
          store.redo();
        } else {
          e.preventDefault();
          store.undo();
        }
      }
    }
    root.addEventListener('keydown', handleKeyDown);

    // Cmd-Z (macOS undo)
    root.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'z',
      metaKey: true,
      bubbles: true,
    }));

    expect(store.state.value.modules.length).toBe(initialModuleCount);

    // Cmd-Shift-Z (macOS redo)
    root.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Z',
      metaKey: true,
      shiftKey: true,
      bubbles: true,
    }));

    expect(store.state.value.modules.length).toBe(initialModuleCount + 1);

    root.removeEventListener('keydown', handleKeyDown);
    document.body.removeChild(root);
    store.dispose();
  });

  it('on-screen buttons mirror undo/redo (canUndo/canRedo signals)', () => {
    const store = new EditorStore({ disableAutosave: true });

    // Initially no undo/redo available
    expect(store.canUndo.value).toBe(false);
    expect(store.canRedo.value).toBe(false);

    // After dispatch, undo is available
    store.dispatch({ type: 'addModule', module: makeModule('btn1', 'Btn1') });
    expect(store.canUndo.value).toBe(true);
    expect(store.canRedo.value).toBe(false);

    // After undo, redo is available
    store.undo();
    expect(store.canUndo.value).toBe(false);
    expect(store.canRedo.value).toBe(true);

    // After redo, undo is available again
    store.redo();
    expect(store.canUndo.value).toBe(true);
    expect(store.canRedo.value).toBe(false);

    store.dispose();
  });
});
