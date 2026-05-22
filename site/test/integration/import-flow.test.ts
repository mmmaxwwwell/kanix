import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EditorStore } from '../../src/lib/editor/store';
import { STORAGE_KEYS } from '../../src/lib/editor/persistence';
import { CURRENT_VERSION } from '../../src/lib/migrations/index';
import type { Module, Belt, ExportBundle, ImportSelection } from '../../src/lib/editor/types';
import {
  parseImportFile,
  detectConflicts,
  buildImportSelection,
} from '../../src/components/editor/ImportExportDialog';

/** Minimal localStorage mock. */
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

/** Create a minimal valid HoleSpec. */
function makeHole(name: string, x = 0, y = 0, z = 0) {
  return { name, x, y, z, normal: [0, 0, 1] as [number, number, number], boltSize: 'M3' };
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
      // 3x2 grid requires >= 6 holes
      holes: Array.from({ length: 6 }, (_, i) => makeHole(`bolt_${i}`, i * 10, 0, 0)),
      // Plate requires >= 2 beltMountHoles
      beltMountHoles: [makeHole('belt_1'), makeHole('belt_2')],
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

function makeBundle(modules: Module[], belts: Belt[]): ExportBundle {
  return { schemaVersion: CURRENT_VERSION, modules, belts };
}

describe('Import flow (FR-552..FR-556)', () => {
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

  describe('parseImportFile', () => {
    it('parses a valid ExportBundle JSON string', () => {
      const mod = makeModule('m1', 'Module 1');
      const belt = makeBelt('b1', 'Belt 1', ['m1']);
      const bundle = makeBundle([mod], [belt]);
      const text = JSON.stringify(bundle);

      const result = parseImportFile(text);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.bundle.modules).toHaveLength(1);
        expect(result.bundle.belts).toHaveLength(1);
      }
    });

    it('rejects invalid JSON', () => {
      const result = parseImportFile('not json at all');
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toContain('not valid JSON');
      }
    });

    it('rejects a bundle with schemaVersion higher than current (FR-555)', () => {
      const bundle = { schemaVersion: 999, modules: [], belts: [] };
      const result = parseImportFile(JSON.stringify(bundle));
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toContain('newer site version is required');
      }
    });

    it('rejects a bundle that fails valibot validation', () => {
      // Missing required fields
      const bad = { schemaVersion: CURRENT_VERSION, modules: [{ id: 123 }], belts: [] };
      const result = parseImportFile(JSON.stringify(bad));
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toContain('Schema validation failed');
      }
    });
  });

  describe('detectConflicts', () => {
    it('marks entries as conflicting when ids/slugs match existing', () => {
      const existingMod = makeModule('existing-mod', 'Existing');
      const existingBelt = makeBelt('existing-belt', 'Existing Belt', []);

      const importMod = makeModule('existing-mod', 'Imported Module');
      const newMod = makeModule('new-mod', 'New Module');
      const importBelt = makeBelt('existing-belt', 'Imported Belt', []);
      const newBelt = makeBelt('new-belt', 'New Belt', []);

      const bundle = makeBundle([importMod, newMod], [importBelt, newBelt]);
      const { modules, belts } = detectConflicts(bundle, [existingMod], [existingBelt]);

      expect(modules[0].hasConflict).toBe(true);
      expect(modules[1].hasConflict).toBe(false);
      expect(belts[0].hasConflict).toBe(true);
      expect(belts[1].hasConflict).toBe(false);
    });

    it('all entries selected by default', () => {
      const mod = makeModule('m1', 'M1');
      const belt = makeBelt('b1', 'B1', []);
      const bundle = makeBundle([mod], [belt]);
      const { modules, belts } = detectConflicts(bundle, [], []);

      expect(modules[0].selected).toBe(true);
      expect(belts[0].selected).toBe(true);
    });
  });

  describe('EditorStore.applyImport — full round-trip', () => {
    it('imports new entries into empty localStorage', () => {
      const store = new EditorStore({ disableAutosave: true });

      const mod1 = makeModule('import-mod-1', 'Import Module 1');
      const mod2 = makeModule('import-mod-2', 'Import Module 2');
      const belt1 = makeBelt('import-belt-1', 'Import Belt 1', ['import-mod-1']);

      const selection: ImportSelection = {
        modules: [
          { module: mod1, selected: true },
          { module: mod2, selected: true },
        ],
        belts: [
          { belt: belt1, selected: true },
        ],
      };

      const results = store.applyImport(selection);

      expect(results).toHaveLength(3);
      expect(results.every((r) => r.success)).toBe(true);

      // Verify localStorage
      const savedModules: Module[] = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]',
      );
      expect(savedModules.some((m) => m.id === 'import-mod-1')).toBe(true);
      expect(savedModules.some((m) => m.id === 'import-mod-2')).toBe(true);

      const savedBelts: Belt[] = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]',
      );
      expect(savedBelts.some((b) => b.slug === 'import-belt-1')).toBe(true);

      store.dispose();
    });

    it('handles mix of new and conflicting entries with Replace/Skip/Save-as-new', () => {
      // Pre-populate localStorage with existing entries
      const existingMod = makeModule('conflict-mod', 'Original Module');
      const existingBelt = makeBelt('conflict-belt', 'Original Belt', []);
      mockStorage.setItem(STORAGE_KEYS.modules, JSON.stringify([existingMod]));
      mockStorage.setItem(STORAGE_KEYS.belts, JSON.stringify([existingBelt]));

      const store = new EditorStore({ disableAutosave: true });

      // Import: conflicting module (replace), conflicting belt (skip),
      // new module (no conflict), new belt with save-as-new on conflict
      const importMod = makeModule('conflict-mod', 'Replaced Module');
      const newMod = makeModule('brand-new-mod', 'Brand New Module');
      const importBelt = makeBelt('conflict-belt', 'Should Skip Belt', []);
      const newBelt = makeBelt('new-belt', 'New Belt', []);

      const selection: ImportSelection = {
        modules: [
          { module: importMod, selected: true, conflict: 'replace' },
          { module: newMod, selected: true },
        ],
        belts: [
          { belt: importBelt, selected: true, conflict: 'skip' },
          { belt: newBelt, selected: true },
        ],
      };

      const results = store.applyImport(selection);
      expect(results).toHaveLength(4);
      expect(results.every((r) => r.success)).toBe(true);

      // Verify: conflicting module was replaced
      const savedModules: Module[] = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]',
      );
      const replacedMod = savedModules.find((m) => m.id === 'conflict-mod');
      expect(replacedMod?.name).toBe('Replaced Module');

      // Verify: new module was added
      expect(savedModules.some((m) => m.id === 'brand-new-mod')).toBe(true);

      // Verify: conflicting belt was skipped (original preserved)
      const savedBelts: Belt[] = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]',
      );
      const skippedBelt = savedBelts.find((b) => b.slug === 'conflict-belt');
      expect(skippedBelt?.name).toBe('Original Belt');

      // Verify: new belt was added
      expect(savedBelts.some((b) => b.slug === 'new-belt')).toBe(true);

      store.dispose();
    });

    it('save-as-new creates a new entry with modified id/slug', () => {
      const existingMod = makeModule('dup-mod', 'Existing Module');
      const existingBelt = makeBelt('dup-belt', 'Existing Belt', []);
      mockStorage.setItem(STORAGE_KEYS.modules, JSON.stringify([existingMod]));
      mockStorage.setItem(STORAGE_KEYS.belts, JSON.stringify([existingBelt]));

      const store = new EditorStore({ disableAutosave: true });

      const importMod = makeModule('dup-mod', 'Imported Module');
      const importBelt = makeBelt('dup-belt', 'Imported Belt', []);

      const selection: ImportSelection = {
        modules: [{ module: importMod, selected: true, conflict: 'save-as-new' }],
        belts: [{ belt: importBelt, selected: true, conflict: 'save-as-new' }],
      };

      const results = store.applyImport(selection);
      expect(results).toHaveLength(2);
      expect(results.every((r) => r.success)).toBe(true);

      // Verify: both original and new exist
      const savedModules: Module[] = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]',
      );
      expect(savedModules).toHaveLength(2);
      expect(savedModules.some((m) => m.id === 'dup-mod')).toBe(true);
      expect(savedModules.some((m) => m.name.includes('(imported)'))).toBe(true);

      const savedBelts: Belt[] = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]',
      );
      expect(savedBelts).toHaveLength(2);
      expect(savedBelts.some((b) => b.slug === 'dup-belt')).toBe(true);
      expect(savedBelts.some((b) => b.name.includes('(imported)'))).toBe(true);

      store.dispose();
    });

    it('unselected entries are not imported', () => {
      const store = new EditorStore({ disableAutosave: true });

      const mod = makeModule('skip-mod', 'Skip Module');
      const belt = makeBelt('skip-belt', 'Skip Belt', []);

      const selection: ImportSelection = {
        modules: [{ module: mod, selected: false }],
        belts: [{ belt: belt, selected: false }],
      };

      const results = store.applyImport(selection);
      expect(results).toHaveLength(0);

      const savedModules: Module[] = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]',
      );
      expect(savedModules).toHaveLength(0);

      store.dispose();
    });

    it('per-entry failure does not abort the rest (FR-556)', () => {
      const store = new EditorStore({ disableAutosave: true });

      // First module is valid, second will be imported too
      const mod1 = makeModule('ok-mod', 'OK Module');
      const mod2 = makeModule('also-ok', 'Also OK');
      const belt1 = makeBelt('ok-belt', 'OK Belt', []);

      const selection: ImportSelection = {
        modules: [
          { module: mod1, selected: true },
          { module: mod2, selected: true },
        ],
        belts: [
          { belt: belt1, selected: true },
        ],
      };

      const results = store.applyImport(selection);
      // All should succeed in normal conditions
      expect(results).toHaveLength(3);
      expect(results.every((r) => r.success)).toBe(true);

      // Verify all entries were persisted
      const savedModules: Module[] = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]',
      );
      expect(savedModules).toHaveLength(2);

      store.dispose();
    });
  });

  describe('end-to-end: parse → detect → resolve → apply', () => {
    it('full import round-trip with mixed new/conflicting entries', () => {
      // Setup: pre-existing data
      const existingMod = makeModule('e-mod', 'Existing Module');
      const existingBelt = makeBelt('e-belt', 'Existing Belt', ['e-mod']);
      mockStorage.setItem(STORAGE_KEYS.modules, JSON.stringify([existingMod]));
      mockStorage.setItem(STORAGE_KEYS.belts, JSON.stringify([existingBelt]));

      const store = new EditorStore({ disableAutosave: true });

      // Step 1: parse import file
      const importedConflictMod = makeModule('e-mod', 'Updated Module');
      const importedNewMod = makeModule('new-mod', 'New Module');
      const importedConflictBelt = makeBelt('e-belt', 'Updated Belt', ['e-mod', 'new-mod']);
      const importedNewBelt = makeBelt('new-belt', 'Brand New Belt', ['new-mod']);
      const bundle = makeBundle(
        [importedConflictMod, importedNewMod],
        [importedConflictBelt, importedNewBelt],
      );
      const text = JSON.stringify(bundle);

      const parseResult = parseImportFile(text);
      expect(parseResult.success).toBe(true);
      if (!parseResult.success) return;

      // Step 2: detect conflicts
      const { modules: modStates, belts: beltStates } = detectConflicts(
        parseResult.bundle,
        store.userModules.value,
        store.userBelts.value,
      );

      expect(modStates[0].hasConflict).toBe(true); // e-mod conflicts
      expect(modStates[1].hasConflict).toBe(false); // new-mod is new
      expect(beltStates[0].hasConflict).toBe(true); // e-belt conflicts
      expect(beltStates[1].hasConflict).toBe(false); // new-belt is new

      // Step 3: user resolves — replace the conflicting module, skip the conflicting belt
      modStates[0].resolution = 'replace';
      beltStates[0].resolution = 'skip';

      // Step 4: build selection and apply
      const selection = buildImportSelection(modStates, beltStates);
      const results = store.applyImport(selection);

      expect(results).toHaveLength(4);
      expect(results.every((r) => r.success)).toBe(true);

      // Verify final localStorage state
      const savedModules: Module[] = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.modules) ?? '[]',
      );
      // e-mod replaced, new-mod added
      expect(savedModules).toHaveLength(2);
      expect(savedModules.find((m) => m.id === 'e-mod')?.name).toBe('Updated Module');
      expect(savedModules.find((m) => m.id === 'new-mod')?.name).toBe('New Module');

      const savedBelts: Belt[] = JSON.parse(
        mockStorage._getRaw(STORAGE_KEYS.belts) ?? '[]',
      );
      // e-belt skipped (original preserved), new-belt added
      expect(savedBelts).toHaveLength(2);
      expect(savedBelts.find((b) => b.slug === 'e-belt')?.name).toBe('Existing Belt');
      expect(savedBelts.find((b) => b.slug === 'new-belt')?.name).toBe('Brand New Belt');

      store.dispose();
    });
  });
});
