/**
 * ImportExportDialog — per-entry checkbox UI for export (FR-550, FR-551)
 * and import with conflict resolution (FR-552..FR-556).
 *
 * Export: presents all saved Modules and Belts with individual checkboxes.
 * Import: file picker → JSON parse → valibot validate → per-entry checkboxes
 * with conflict UI (Replace / Skip / Save as new). Per-entry failure does not
 * abort the rest (FR-556).
 */
import { useState, useRef, useEffect, useCallback } from 'preact/hooks';
import * as v from 'valibot';
import type { Module, Belt, ExportBundle, ImportSelection, ImportEntryResult } from '../../lib/editor/types';
import { ExportBundleSchema } from '../../lib/editor/schemas';
import { CURRENT_VERSION, migrate, MigrationError } from '../../lib/migrations/index';

/** Conflict resolution strategy for a single entry. */
export type ConflictResolution = 'replace' | 'skip' | 'save-as-new';

/** Result of parsing an import file. */
export type ImportParseResult =
  | { success: true; bundle: ExportBundle }
  | { success: false; error: string };

/** Per-entry import state used internally by the dialog. */
export interface ImportEntryState<T> {
  entry: T;
  selected: boolean;
  hasConflict: boolean;
  resolution: ConflictResolution;
  error?: string;
}

export interface ImportExportDialogProps {
  /** Whether the dialog is open. */
  open: boolean;
  /** Dialog mode: 'export' or 'import'. */
  mode: 'export' | 'import';
  /** All modules available for export / used for conflict detection on import. */
  modules: Module[];
  /** All belts available for export / used for conflict detection on import. */
  belts: Belt[];
  /** Called when the user closes the dialog. */
  onClose: () => void;
  /**
   * Called when the user confirms an import.
   * Receives the resolved ImportSelection; the parent persists entries.
   * Returns per-entry results (FR-556: per-entry failure reporting).
   */
  onImport?: (selection: ImportSelection) => ImportEntryResult[];
}

/** Format today as YYYY-MM-DD. */
function todayISO(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Build the suggested filename per IC-004. */
function buildFilename(belts: Belt[]): string {
  const slug = belts.length === 1 ? belts[0].slug : 'bundle';
  return `kanix-belt-${slug}-${todayISO()}.json`;
}

/**
 * Parse and validate an import file's text content.
 * Runs JSON parse → migration (FR-554, FR-555) → valibot validation.
 * Exported for testing.
 */
export function parseImportFile(text: string): ImportParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { success: false, error: 'File is not valid JSON.' };
  }

  // Run through migration chain (handles FR-554 version compat, FR-555 newer version rejection)
  let migrated: ExportBundle;
  try {
    migrated = migrate(parsed);
  } catch (err) {
    if (err instanceof MigrationError) {
      return { success: false, error: err.message };
    }
    return { success: false, error: 'Failed to migrate bundle to current schema version.' };
  }

  // Validate with valibot schema
  const result = v.safeParse(ExportBundleSchema, migrated);
  if (!result.success) {
    const issues = result.issues.map((i) => i.message).join('; ');
    return { success: false, error: `Schema validation failed: ${issues}` };
  }

  return { success: true, bundle: result.output as ExportBundle };
}

/**
 * Detect conflicts between imported entries and existing ones.
 * Returns ImportEntryState arrays with conflict flags set.
 */
export function detectConflicts(
  bundle: ExportBundle,
  existingModules: Module[],
  existingBelts: Belt[],
): {
  modules: ImportEntryState<Module>[];
  belts: ImportEntryState<Belt>[];
} {
  const existingModuleIds = new Set(existingModules.map((m) => m.id));
  const existingBeltSlugs = new Set(existingBelts.map((b) => b.slug));

  const moduleStates: ImportEntryState<Module>[] = bundle.modules.map((m) => ({
    entry: m,
    selected: true,
    hasConflict: existingModuleIds.has(m.id),
    resolution: existingModuleIds.has(m.id) ? 'replace' as ConflictResolution : 'replace' as ConflictResolution,
  }));

  const beltStates: ImportEntryState<Belt>[] = bundle.belts.map((b) => ({
    entry: b,
    selected: true,
    hasConflict: existingBeltSlugs.has(b.slug),
    resolution: existingBeltSlugs.has(b.slug) ? 'replace' as ConflictResolution : 'replace' as ConflictResolution,
  }));

  return { modules: moduleStates, belts: beltStates };
}

/**
 * Build an ImportSelection from the current dialog state.
 * Exported for testing.
 */
export function buildImportSelection(
  moduleStates: ImportEntryState<Module>[],
  beltStates: ImportEntryState<Belt>[],
): ImportSelection {
  return {
    modules: moduleStates.map((s) => ({
      module: s.entry,
      selected: s.selected,
      conflict: s.hasConflict ? s.resolution : undefined,
    })),
    belts: beltStates.map((s) => ({
      belt: s.entry,
      selected: s.selected,
      conflict: s.hasConflict ? s.resolution : undefined,
    })),
  };
}

export default function ImportExportDialog({
  open,
  mode,
  modules,
  belts,
  onClose,
  onImport,
}: ImportExportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // -- Export state --
  const [checkedModules, setCheckedModules] = useState<Set<string>>(new Set());
  const [checkedBelts, setCheckedBelts] = useState<Set<string>>(new Set());

  // -- Import state --
  const [importError, setImportError] = useState<string | null>(null);
  const [importModules, setImportModules] = useState<ImportEntryState<Module>[]>([]);
  const [importBelts, setImportBelts] = useState<ImportEntryState<Belt>[]>([]);
  const [importResults, setImportResults] = useState<ImportEntryResult[] | null>(null);
  const [fileLoaded, setFileLoaded] = useState(false);

  // Reset state when dialog opens
  useEffect(() => {
    if (open) {
      if (mode === 'export') {
        setCheckedModules(new Set(modules.map((m) => m.id)));
        setCheckedBelts(new Set(belts.map((b) => b.slug)));
      }
      // Reset import state
      setImportError(null);
      setImportModules([]);
      setImportBelts([]);
      setImportResults(null);
      setFileLoaded(false);
    }
  }, [open, mode, modules, belts]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // -- Export handlers --

  const toggleModule = useCallback((id: string) => {
    setCheckedModules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const toggleBelt = useCallback((slug: string) => {
    setCheckedBelts((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) {
        next.delete(slug);
      } else {
        next.add(slug);
      }
      return next;
    });
  }, []);

  const handleExport = useCallback(() => {
    const selectedModules = modules.filter((m) => checkedModules.has(m.id));
    const selectedBelts = belts.filter((b) => checkedBelts.has(b.slug));

    const bundle: ExportBundle = {
      schemaVersion: CURRENT_VERSION,
      modules: selectedModules,
      belts: selectedBelts,
    };

    const json = JSON.stringify(bundle, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = buildFilename(selectedBelts);
    document.body.appendChild(a);
    a.click();

    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    onClose();
  }, [modules, belts, checkedModules, checkedBelts, onClose]);

  // -- Import handlers --

  const handleFileSelect = useCallback((e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    setImportError(null);
    setImportResults(null);

    const reader = new FileReader();
    reader.onload = () => {
      const text = reader.result as string;
      const result = parseImportFile(text);

      if (!result.success) {
        setImportError(result.error);
        setFileLoaded(false);
        return;
      }

      const conflicts = detectConflicts(result.bundle, modules, belts);
      setImportModules(conflicts.modules);
      setImportBelts(conflicts.belts);
      setFileLoaded(true);
    };
    reader.onerror = () => {
      setImportError('Failed to read file.');
      setFileLoaded(false);
    };
    reader.readAsText(file);
  }, [modules, belts]);

  const toggleImportModule = useCallback((idx: number) => {
    setImportModules((prev) => prev.map((s, i) =>
      i === idx ? { ...s, selected: !s.selected } : s,
    ));
  }, []);

  const toggleImportBelt = useCallback((idx: number) => {
    setImportBelts((prev) => prev.map((s, i) =>
      i === idx ? { ...s, selected: !s.selected } : s,
    ));
  }, []);

  const setModuleResolution = useCallback((idx: number, resolution: ConflictResolution) => {
    setImportModules((prev) => prev.map((s, i) =>
      i === idx ? { ...s, resolution } : s,
    ));
  }, []);

  const setBeltResolution = useCallback((idx: number, resolution: ConflictResolution) => {
    setImportBelts((prev) => prev.map((s, i) =>
      i === idx ? { ...s, resolution } : s,
    ));
  }, []);

  const handleImport = useCallback(() => {
    if (!onImport) return;

    const selection = buildImportSelection(importModules, importBelts);
    const results = onImport(selection);
    setImportResults(results);

    // If all succeeded, close after a brief display
    const allOk = results.every((r) => r.success);
    if (allOk) {
      onClose();
    }
  }, [importModules, importBelts, onImport, onClose]);

  const hasExportSelection = checkedModules.size > 0 || checkedBelts.size > 0;
  const hasImportSelection = importModules.some((s) => s.selected) || importBelts.some((s) => s.selected);

  // -- Render --

  return (
    <dialog
      ref={dialogRef}
      class="import-export-dialog"
      aria-label={mode === 'export' ? 'Export' : 'Import'}
      onClose={onClose}
    >
      <div class="import-export-dialog__content">
        <h3 class="import-export-dialog__title">
          {mode === 'export' ? 'Export' : 'Import'}
        </h3>

        {mode === 'export' ? (
          /* ---- Export UI ---- */
          <>
            {modules.length > 0 && (
              <section class="import-export-dialog__section">
                <h4 class="import-export-dialog__section-title">Modules</h4>
                <ul class="import-export-dialog__list">
                  {modules.map((m) => (
                    <li key={m.id} class="import-export-dialog__item">
                      <label>
                        <input
                          type="checkbox"
                          checked={checkedModules.has(m.id)}
                          onChange={() => toggleModule(m.id)}
                        />
                        {' '}{m.name}
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {belts.length > 0 && (
              <section class="import-export-dialog__section">
                <h4 class="import-export-dialog__section-title">Belts</h4>
                <ul class="import-export-dialog__list">
                  {belts.map((b) => (
                    <li key={b.slug} class="import-export-dialog__item">
                      <label>
                        <input
                          type="checkbox"
                          checked={checkedBelts.has(b.slug)}
                          onChange={() => toggleBelt(b.slug)}
                        />
                        {' '}{b.name}
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {modules.length === 0 && belts.length === 0 && (
              <p class="import-export-dialog__empty">No saved entries to export.</p>
            )}

            <div class="import-export-dialog__actions">
              <button
                type="button"
                class="import-export-dialog__btn import-export-dialog__btn--cancel"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                class="import-export-dialog__btn import-export-dialog__btn--export"
                disabled={!hasExportSelection}
                onClick={handleExport}
              >
                Export
              </button>
            </div>
          </>
        ) : (
          /* ---- Import UI ---- */
          <>
            {!fileLoaded && !importResults && (
              <div class="import-export-dialog__file-picker">
                <p>Select a JSON file to import.</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileSelect}
                  aria-label="Choose import file"
                />
              </div>
            )}

            {importError && (
              <p class="import-export-dialog__error" role="alert">{importError}</p>
            )}

            {fileLoaded && !importResults && (
              <>
                {importModules.length > 0 && (
                  <section class="import-export-dialog__section">
                    <h4 class="import-export-dialog__section-title">Modules</h4>
                    <ul class="import-export-dialog__list">
                      {importModules.map((s, idx) => (
                        <li key={s.entry.id} class="import-export-dialog__item">
                          <label>
                            <input
                              type="checkbox"
                              checked={s.selected}
                              onChange={() => toggleImportModule(idx)}
                            />
                            {' '}{s.entry.name}
                          </label>
                          {s.hasConflict && s.selected && (
                            <span class="import-export-dialog__conflict">
                              {' '}(conflict){' '}
                              <select
                                value={s.resolution}
                                onChange={(e) => setModuleResolution(idx, (e.target as HTMLSelectElement).value as ConflictResolution)}
                                aria-label={`Conflict resolution for ${s.entry.name}`}
                              >
                                <option value="replace">Replace</option>
                                <option value="skip">Skip</option>
                                <option value="save-as-new">Save as new</option>
                              </select>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {importBelts.length > 0 && (
                  <section class="import-export-dialog__section">
                    <h4 class="import-export-dialog__section-title">Belts</h4>
                    <ul class="import-export-dialog__list">
                      {importBelts.map((s, idx) => (
                        <li key={s.entry.slug} class="import-export-dialog__item">
                          <label>
                            <input
                              type="checkbox"
                              checked={s.selected}
                              onChange={() => toggleImportBelt(idx)}
                            />
                            {' '}{s.entry.name}
                          </label>
                          {s.hasConflict && s.selected && (
                            <span class="import-export-dialog__conflict">
                              {' '}(conflict){' '}
                              <select
                                value={s.resolution}
                                onChange={(e) => setBeltResolution(idx, (e.target as HTMLSelectElement).value as ConflictResolution)}
                                aria-label={`Conflict resolution for ${s.entry.name}`}
                              >
                                <option value="replace">Replace</option>
                                <option value="skip">Skip</option>
                                <option value="save-as-new">Save as new</option>
                              </select>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {importModules.length === 0 && importBelts.length === 0 && (
                  <p class="import-export-dialog__empty">The file contains no entries to import.</p>
                )}

                <div class="import-export-dialog__actions">
                  <button
                    type="button"
                    class="import-export-dialog__btn import-export-dialog__btn--cancel"
                    onClick={onClose}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    class="import-export-dialog__btn import-export-dialog__btn--import"
                    disabled={!hasImportSelection}
                    onClick={handleImport}
                  >
                    Import
                  </button>
                </div>
              </>
            )}

            {importResults && (
              <div class="import-export-dialog__results">
                <h4 class="import-export-dialog__section-title">Import Results</h4>
                <ul class="import-export-dialog__list">
                  {importResults.map((r, idx) => (
                    <li key={idx} class="import-export-dialog__item">
                      {r.success ? '✓' : '✗'} {r.name}
                      {r.error && (
                        <span class="import-export-dialog__entry-error"> — {r.error}</span>
                      )}
                    </li>
                  ))}
                </ul>
                <div class="import-export-dialog__actions">
                  <button
                    type="button"
                    class="import-export-dialog__btn import-export-dialog__btn--cancel"
                    onClick={onClose}
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}

/**
 * Build an ExportBundle from selected modules and belts.
 * Exported for testing — the component uses this internally.
 */
export function buildExportBundle(
  modules: Module[],
  belts: Belt[],
): ExportBundle {
  return {
    schemaVersion: CURRENT_VERSION,
    modules,
    belts,
  };
}
