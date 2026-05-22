/**
 * Keyboard shortcuts for the belt editor (FR-801).
 *
 * Attaches a global keydown listener at the editor root:
 * - Ctrl-Z / Cmd-Z → undo
 * - Ctrl-Shift-Z / Cmd-Shift-Z → redo
 */
import { useEffect, useRef } from 'preact/hooks';
import type { EditorStore } from './store';

export interface UseEditorKeyboardShortcutsOptions {
  store: EditorStore;
}

/**
 * Preact hook that binds undo/redo keyboard shortcuts to an editor root element.
 * Returns a ref to attach to the root element.
 */
export function useEditorKeyboardShortcuts({ store }: UseEditorKeyboardShortcutsOptions) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    function handleKeyDown(e: KeyboardEvent) {
      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod) return;

      if (e.key === 'z' || e.key === 'Z') {
        if (e.shiftKey) {
          // Ctrl-Shift-Z / Cmd-Shift-Z → redo
          e.preventDefault();
          store.redo();
        } else {
          // Ctrl-Z / Cmd-Z → undo
          e.preventDefault();
          store.undo();
        }
      }
    }

    el.addEventListener('keydown', handleKeyDown);
    return () => el.removeEventListener('keydown', handleKeyDown);
  }, [store]);

  return rootRef;
}
