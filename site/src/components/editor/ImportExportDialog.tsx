/**
 * ImportExportDialog — per-entry checkbox UI for export (FR-550, FR-551).
 *
 * Presents all saved Modules and Belts with individual checkboxes.
 * Export produces a JSON file download conforming to ExportBundle (IC-004).
 */
import { useState, useRef, useEffect, useCallback } from 'preact/hooks';
import type { Module, Belt, ExportBundle } from '../../lib/editor/types';
import { CURRENT_VERSION } from '../../lib/migrations/index';

export interface ImportExportDialogProps {
  /** Whether the dialog is open. */
  open: boolean;
  /** All modules available for export. */
  modules: Module[];
  /** All belts available for export. */
  belts: Belt[];
  /** Called when the user closes the dialog. */
  onClose: () => void;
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

export default function ImportExportDialog({
  open,
  modules,
  belts,
  onClose,
}: ImportExportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Track checked state per module id and belt slug
  const [checkedModules, setCheckedModules] = useState<Set<string>>(new Set());
  const [checkedBelts, setCheckedBelts] = useState<Set<string>>(new Set());

  // Reset selections when dialog opens
  useEffect(() => {
    if (open) {
      setCheckedModules(new Set(modules.map((m) => m.id)));
      setCheckedBelts(new Set(belts.map((b) => b.slug)));
    }
  }, [open, modules, belts]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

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

    // Clean up
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    onClose();
  }, [modules, belts, checkedModules, checkedBelts, onClose]);

  const hasSelection = checkedModules.size > 0 || checkedBelts.size > 0;

  return (
    <dialog
      ref={dialogRef}
      class="import-export-dialog"
      aria-label="Export"
      onClose={onClose}
    >
      <div class="import-export-dialog__content">
        <h3 class="import-export-dialog__title">Export</h3>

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
            disabled={!hasSelection}
            onClick={handleExport}
          >
            Export
          </button>
        </div>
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
