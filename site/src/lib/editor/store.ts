/**
 * EditorStore — top-level reactive state manager for the belt editor.
 *
 * Implements FR-502, FR-503:
 * - FR-502: System-supplied Belt presets loaded from bundled loadouts.ts
 *   at init time; system Modules derived from bundled Belt presets
 *   (any Module referenced by a bundled Belt is read-only in the library).
 * - FR-503: localStorage entries for preset slugs take precedence over
 *   bundled defaults.
 *
 * Exposes Preact signals for reactive UI binding. Subscribes to action
 * dispatches; updates signals; orchestrates persistence (debounced
 * autosave on every action, manual save commits immediately).
 */

import { signal, computed, type Signal, type ReadonlySignal } from '@preact/signals';
import type { Belt, Module, ImportSelection, ImportEntryResult } from './types';
import { type Action, type EditorState, apply, invert } from './actions';
import { KV, STORAGE_KEYS, type KVOptions } from './persistence';
import { belts as bundledBelts, beltModules as bundledModules } from '../../data/loadouts';
import { stockModules } from '../../data/stock-modules';
import {
  validateModuleForSave,
  formatValidationErrors,
  type AttachmentLookup,
  type SaveValidationResult,
} from './save-validation';

export interface EditorStoreOptions {
  /** Debounce interval for autosave in ms. Default: 500. */
  autosaveMs?: number;
  /** Disable autosave entirely. Default: false. */
  disableAutosave?: boolean;
  /** KV options forwarded to persistence layer (e.g. safeMode). */
  kvOptions?: KVOptions;
}

/**
 * Top-level editor store. Manages:
 * - Module library (user + system-derived read-only modules)
 * - Belt library (user-saved + bundled presets)
 * - Active editor state (current belt + its modules)
 * - Action dispatching with undo/redo history
 * - Persistence to localStorage via KV wrapper
 */
export class EditorStore {
  // -- Persistence layer --
  private readonly modulesKV: KV<Module[]>;
  private readonly beltsKV: KV<Belt[]>;

  // -- Signals: library --
  /** User-saved modules (persisted to localStorage). */
  readonly userModules: Signal<Module[]>;
  /** User-saved belts (persisted to localStorage). */
  readonly userBelts: Signal<Belt[]>;
  /** System modules derived from bundled Belt presets (read-only). */
  readonly systemModules: ReadonlySignal<Module[]>;
  /** System belts from bundled presets (read-only). */
  readonly systemBelts: ReadonlySignal<Belt[]>;
  /** All modules: user-saved + system (user takes precedence by id). */
  readonly allModules: ReadonlySignal<Module[]>;
  /** All belts: user-saved + system (user takes precedence by slug per FR-503). */
  readonly allBelts: ReadonlySignal<Belt[]>;

  // -- Signals: active editor --
  /** The currently active editor state (belt + modules for that belt). */
  readonly state: Signal<EditorState>;
  /** Whether the active state has unsaved changes. */
  readonly dirty: Signal<boolean>;

  // -- Undo/redo --
  private undoStack: Action[] = [];
  private redoStack: Action[] = [];
  private readonly undoCount: Signal<number>;
  private readonly redoCount: Signal<number>;
  readonly canUndo: ReadonlySignal<boolean>;
  readonly canRedo: ReadonlySignal<boolean>;

  // -- Autosave --
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly autosaveMs: number;
  private readonly disableAutosave: boolean;

  constructor(options: EditorStoreOptions = {}) {
    this.autosaveMs = options.autosaveMs ?? 500;
    this.disableAutosave = options.disableAutosave ?? false;

    // Init persistence
    this.modulesKV = new KV<Module[]>(STORAGE_KEYS.modules, options.kvOptions);
    this.beltsKV = new KV<Belt[]>(STORAGE_KEYS.belts, options.kvOptions);

    // Load user data from localStorage (may be null on first load)
    const savedModules = this.modulesKV.read() ?? [];
    const savedBelts = this.beltsKV.read() ?? [];

    // Init library signals
    this.userModules = signal<Module[]>(savedModules);
    this.userBelts = signal<Belt[]>(savedBelts);

    // System modules: stock modules (user-facing recipes) plus every module
    // referenced by bundled belts (needed so belt slots can resolve their
    // module reference). Belt-generated modules are hidden from the gallery
    // downstream — see `Gallery.tsx` filtering on the `mod-` id prefix.
    this.systemModules = computed(() => [...stockModules, ...bundledModules]);

    // System belts: the bundled belt presets.
    this.systemBelts = computed(() => bundledBelts);

    // Merged views: user entries take precedence by id/slug (FR-503).
    this.allModules = computed(() => {
      const userIds = new Set(this.userModules.value.map((m) => m.id));
      const system = this.systemModules.value.filter((m) => !userIds.has(m.id));
      return [...this.userModules.value, ...system];
    });

    this.allBelts = computed(() => {
      const userSlugs = new Set(this.userBelts.value.map((b) => b.slug));
      const system = this.systemBelts.value.filter((b) => !userSlugs.has(b.slug));
      return [...this.userBelts.value, ...system];
    });

    // Init editor state with an empty belt
    this.state = signal<EditorState>({
      modules: [],
      belt: {
        slug: '',
        name: 'New Belt',
        width: 38,
        slots: [],
      },
    });

    this.dirty = signal(false);

    // Undo/redo signals (use counter signals so computed reacts)
    this.undoCount = signal(0);
    this.redoCount = signal(0);
    this.canUndo = computed(() => this.undoCount.value > 0);
    this.canRedo = computed(() => this.redoCount.value > 0);
  }

  /**
   * Dispatch an action: apply it to the current state, push to undo
   * stack, clear redo stack, mark dirty, and schedule autosave.
   */
  dispatch(action: Action): void {
    const newState = apply(this.state.value, action);
    this.state.value = newState;
    this.undoStack.push(action);
    this.redoStack = [];
    this.dirty.value = true;
    this.notifyUndoRedo();
    this.scheduleAutosave();
  }

  /** Undo the last action. */
  undo(): boolean {
    if (this.undoStack.length === 0) return false;

    const action = this.undoStack.pop()!;
    const inverse = invert(action);
    this.state.value = apply(this.state.value, inverse);
    this.redoStack.push(action);
    this.dirty.value = true;
    this.notifyUndoRedo();
    this.scheduleAutosave();
    return true;
  }

  /** Redo the last undone action. */
  redo(): boolean {
    if (this.redoStack.length === 0) return false;

    const action = this.redoStack.pop()!;
    this.state.value = apply(this.state.value, action);
    this.undoStack.push(action);
    this.dirty.value = true;
    this.notifyUndoRedo();
    this.scheduleAutosave();
    return true;
  }

  /**
   * Load a belt into the active editor. Resolves the belt's module
   * references from the merged library.
   */
  loadBelt(slug: string): boolean {
    const belt = this.allBelts.value.find((b) => b.slug === slug);
    if (!belt) return false;

    // Collect modules referenced by this belt's slots
    const moduleIds = new Set<string>();
    for (const slot of belt.slots) {
      if (slot.kind === 'single') {
        moduleIds.add(slot.moduleId);
      } else {
        for (const id of slot.candidateModuleIds) {
          moduleIds.add(id);
        }
      }
    }

    const modules = this.allModules.value.filter((m) => moduleIds.has(m.id));

    this.state.value = { modules, belt };
    this.undoStack = [];
    this.redoStack = [];
    this.dirty.value = false;
    this.notifyUndoRedo();
    return true;
  }

  /**
   * Save the current editor state to localStorage immediately.
   * Updates both the modules and belts KV stores.
   */
  save(): void {
    this.cancelAutosave();
    const { belt, modules } = this.state.value;

    // Update user belts: replace existing by slug, or append
    const belts = [...this.userBelts.value];
    const beltIdx = belts.findIndex((b) => b.slug === belt.slug);
    const beltWithTimestamp = { ...belt, updatedAt: new Date().toISOString() };
    if (beltIdx >= 0) {
      belts[beltIdx] = beltWithTimestamp;
    } else {
      belts.push(beltWithTimestamp);
    }
    this.userBelts.value = belts;
    this.beltsKV.write(belts);

    // Update user modules: merge by id
    const existingModules = [...this.userModules.value];
    for (const mod of modules) {
      // Skip system modules that haven't been modified
      if (this.isSystemModule(mod.id) && !this.dirty.value) continue;
      const idx = existingModules.findIndex((m) => m.id === mod.id);
      const modWithTimestamp = { ...mod, updatedAt: new Date().toISOString() };
      if (idx >= 0) {
        existingModules[idx] = modWithTimestamp;
      } else {
        existingModules.push(modWithTimestamp);
      }
    }
    this.userModules.value = existingModules;
    this.modulesKV.write(existingModules);

    this.dirty.value = false;
  }

  /**
   * Validated save: run snap + collision checks before persisting (FR-252, FR-253, FR-282).
   *
   * @param lookup        Resolves attachmentSlug → Attachment for snap/collision math.
   * @param skipCollisions If true, skip collision check; saved Modules get `validatedCollisions: false` (FR-282 b).
   * @param onLoadingCollisions Optional callback invoked when the collision worker is being lazy-loaded (FR-282 a toast).
   * @returns Validation result. If `valid`, the save was committed; otherwise it was blocked.
   */
  async saveWithValidation(
    lookup: AttachmentLookup,
    skipCollisions = false,
    onLoadingCollisions?: () => void,
  ): Promise<SaveValidationResult> {
    const { modules } = this.state.value;

    // Notify caller that collision worker is loading (for toast UI)
    if (!skipCollisions && onLoadingCollisions) {
      onLoadingCollisions();
    }

    // Validate every module in the active editor state
    const allResults: SaveValidationResult[] = [];
    for (const mod of modules) {
      if (mod.attachments.length === 0) continue;
      const result = await validateModuleForSave(mod, lookup, skipCollisions);
      allResults.push(result);
    }

    // Merge results
    const merged: SaveValidationResult = {
      valid: allResults.every((r) => r.valid),
      snapErrors: allResults.flatMap((r) => r.snapErrors),
      collisionErrors: allResults.flatMap((r) => r.collisionErrors),
      collisionsChecked: allResults.every((r) => r.collisionsChecked),
    };

    if (!merged.valid) {
      // Block save — return errors for UI to display (FR-253)
      return merged;
    }

    // If collisions were skipped, mark modules with validatedCollisions: false (FR-282 b)
    if (skipCollisions) {
      const updatedModules = modules.map((mod) =>
        mod.attachments.length > 0
          ? { ...mod, validatedCollisions: false as const }
          : mod,
      );
      this.state.value = { ...this.state.value, modules: updatedModules };
    } else {
      // Collision validation passed — remove the flag if it was set previously
      const updatedModules = modules.map((mod) => {
        if ('validatedCollisions' in mod) {
          const { validatedCollisions: _, ...rest } = mod;
          return rest as Module;
        }
        return mod;
      });
      this.state.value = { ...this.state.value, modules: updatedModules };
    }

    // Commit to persistence
    this.save();

    return merged;
  }

  /**
   * Build a human-readable error string from a failed validation (FR-253).
   */
  static formatValidationErrors(result: SaveValidationResult): string {
    return formatValidationErrors(result);
  }

  /** Check if a module id belongs to the system (bundled) set. */
  isSystemModule(moduleId: string): boolean {
    return bundledModules.some((m) => m.id === moduleId);
  }

  /** Check if a belt slug belongs to the system (bundled) set. */
  isSystemBelt(slug: string): boolean {
    return bundledBelts.some((b) => b.slug === slug);
  }

  /** Check if a system belt has a user-saved override in localStorage. */
  hasPresetOverride(slug: string): boolean {
    return this.isSystemBelt(slug) && this.userBelts.value.some((b) => b.slug === slug);
  }

  /**
   * Reset a preset belt to its bundled default (FR-504).
   * Removes the localStorage override for the given slug.
   */
  resetPreset(slug: string): boolean {
    if (!this.isSystemBelt(slug)) return false;

    const belts = this.userBelts.value.filter((b) => b.slug !== slug);
    this.userBelts.value = belts;
    this.beltsKV.write(belts);

    // If the active belt matches, reload from bundled
    if (this.state.value.belt.slug === slug) {
      this.loadBelt(slug);
    }
    return true;
  }

  /** Delete a user-saved belt (not a preset). */
  deleteUserBelt(slug: string): boolean {
    if (this.isSystemBelt(slug)) return false;

    const belts = this.userBelts.value.filter((b) => b.slug !== slug);
    this.userBelts.value = belts;
    this.beltsKV.write(belts);
    return true;
  }

  /**
   * Save a single module to the user library (FR-333).
   * If the module already exists (by id), it is replaced; otherwise appended.
   */
  saveModule(module: Module): void {
    const modules = [...this.userModules.value];
    const idx = modules.findIndex((m) => m.id === module.id);
    const withTimestamp = { ...module, updatedAt: new Date().toISOString() };
    if (idx >= 0) {
      modules[idx] = withTimestamp;
    } else {
      modules.push(withTimestamp);
    }
    this.userModules.value = modules;
    this.modulesKV.write(modules);
  }

  /**
   * Save a single belt to the user library (FR-334).
   * If the belt already exists (by slug), it is replaced; otherwise appended.
   */
  saveBelt(belt: Belt): void {
    const belts = [...this.userBelts.value];
    const idx = belts.findIndex((b) => b.slug === belt.slug);
    const withTimestamp = { ...belt, updatedAt: new Date().toISOString() };
    if (idx >= 0) {
      belts[idx] = withTimestamp;
    } else {
      belts.push(withTimestamp);
    }
    this.userBelts.value = belts;
    this.beltsKV.write(belts);
  }

  /**
   * Create a user copy of a system module for edit-in-place (FR-336).
   * Returns the new module with a fresh id and " (copy)" suffix.
   */
  copySystemModule(moduleId: string): Module | null {
    const original = this.allModules.value.find((m) => m.id === moduleId);
    if (!original) return null;

    const copy: Module = {
      ...original,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      name: `${original.name} (copy)`,
    };
    this.saveModule(copy);
    return copy;
  }

  /** Delete a user-saved module (not a system module). */
  deleteUserModule(moduleId: string): boolean {
    if (this.isSystemModule(moduleId)) return false;

    const modules = this.userModules.value.filter((m) => m.id !== moduleId);
    this.userModules.value = modules;
    this.modulesKV.write(modules);
    return true;
  }

  /**
   * Clear all user data from localStorage (FR-803).
   * Removes both modules and belts keys, resets in-memory state.
   * This is a destructive operation — callers should confirm first.
   */
  clearAll(): void {
    this.cancelAutosave();
    this.modulesKV.remove();
    this.beltsKV.remove();
    this.userModules.value = [];
    this.userBelts.value = [];
    this.state.value = {
      modules: [],
      belt: { slug: '', name: 'New Belt', width: 38, slots: [] },
    };
    this.undoStack = [];
    this.redoStack = [];
    this.dirty.value = false;
    this.notifyUndoRedo();
  }

  /**
   * Apply an ImportSelection to the store (FR-552..FR-556).
   * Per-entry failure does not abort the rest (FR-556).
   * Returns per-entry results for the UI to display.
   */
  applyImport(selection: ImportSelection): ImportEntryResult[] {
    const results: ImportEntryResult[] = [];

    for (const entry of selection.modules) {
      if (!entry.selected) continue;

      try {
        if (entry.conflict === 'skip') {
          results.push({ name: entry.module.name, success: true });
          continue;
        }

        if (entry.conflict === 'save-as-new') {
          const newModule: Module = {
            ...entry.module,
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            name: `${entry.module.name} (imported)`,
          };
          this.saveModule(newModule);
          results.push({ name: newModule.name, success: true });
          continue;
        }

        // 'replace' or no conflict — save directly
        this.saveModule(entry.module);
        results.push({ name: entry.module.name, success: true });
      } catch (err) {
        results.push({
          name: entry.module.name,
          success: false,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    for (const entry of selection.belts) {
      if (!entry.selected) continue;

      try {
        if (entry.conflict === 'skip') {
          results.push({ name: entry.belt.name, success: true });
          continue;
        }

        if (entry.conflict === 'save-as-new') {
          const newBelt: Belt = {
            ...entry.belt,
            slug: `${entry.belt.slug}-imported-${Date.now()}`,
            name: `${entry.belt.name} (imported)`,
          };
          this.saveBelt(newBelt);
          results.push({ name: newBelt.name, success: true });
          continue;
        }

        // 'replace' or no conflict — save directly
        this.saveBelt(entry.belt);
        results.push({ name: entry.belt.name, success: true });
      } catch (err) {
        results.push({
          name: entry.belt.name,
          success: false,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    return results;
  }

  /** Clean up timers. Call when the store is no longer needed. */
  dispose(): void {
    this.cancelAutosave();
  }

  // -- Private helpers --

  private scheduleAutosave(): void {
    if (this.disableAutosave) return;
    this.cancelAutosave();
    this.autosaveTimer = setTimeout(() => {
      this.save();
    }, this.autosaveMs);
  }

  private cancelAutosave(): void {
    if (this.autosaveTimer !== null) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }
  }

  private notifyUndoRedo(): void {
    this.undoCount.value = this.undoStack.length;
    this.redoCount.value = this.redoStack.length;
  }
}
