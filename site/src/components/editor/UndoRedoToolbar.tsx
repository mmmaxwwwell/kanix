/**
 * On-screen undo/redo buttons that mirror the keyboard shortcuts (FR-801).
 */
import type { ReadonlySignal } from '@preact/signals';

export interface UndoRedoToolbarProps {
  canUndo: ReadonlySignal<boolean>;
  canRedo: ReadonlySignal<boolean>;
  onUndo: () => void;
  onRedo: () => void;
}

export default function UndoRedoToolbar({ canUndo, canRedo, onUndo, onRedo }: UndoRedoToolbarProps) {
  return (
    <div class="undo-redo-toolbar" role="toolbar" aria-label="Undo and redo">
      <button
        type="button"
        class="undo-redo-toolbar__btn"
        disabled={!canUndo.value}
        onClick={onUndo}
        aria-label="Undo"
        title="Undo (Ctrl+Z)"
      >
        Undo
      </button>
      <button
        type="button"
        class="undo-redo-toolbar__btn"
        disabled={!canRedo.value}
        onClick={onRedo}
        aria-label="Redo"
        title="Redo (Ctrl+Shift+Z)"
      >
        Redo
      </button>
    </div>
  );
}
