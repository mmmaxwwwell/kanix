import { useMemo, useEffect } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { EditorStore } from '../../lib/editor/store';
import { useEditorKeyboardShortcuts } from '../../lib/editor/keyboard-shortcuts';
import Palette from './Palette';
import PlateEditor from './PlateEditor';
import UndoRedoToolbar from './UndoRedoToolbar';
import type { Module } from '../../lib/editor/types';

/**
 * Top-level Preact island for /belt-editor/new/.
 * Reads `moduleId` from URL search params to load an existing module
 * for editing. If no moduleId, shows a placeholder message directing
 * the user back to the gallery.
 */
export default function ModuleEditorPage() {
  const store = useMemo(() => new EditorStore(), []);
  const rootRef = useEditorKeyboardShortcuts({ store });
  const activeModule = useSignal<Module | null>(null);

  useEffect(() => {
    // Expose store for E2E tests (Playwright needs programmatic access to dispatch actions).
    (window as any).__editorStore = store;

    const params = new URLSearchParams(window.location.search);
    const moduleId = params.get('moduleId');
    if (moduleId) {
      const mod = store.allModules.value.find((m) => m.id === moduleId);
      if (mod) {
        activeModule.value = mod;
      }
    }
  }, []);

  const mod = activeModule.value;

  if (!mod) {
    return (
      <div class="module-editor-page module-editor-page--empty">
        <p>No module selected.</p>
        <a href={`${import.meta.env.BASE_URL}belt-editor/`}>
          &larr; Back to Gallery
        </a>
      </div>
    );
  }

  return (
    <div class="module-editor-page" ref={rootRef} tabIndex={-1}>
      <div class="module-editor-page__header">
        <a href={`${import.meta.env.BASE_URL}belt-editor/`}>
          &larr; Back to Gallery
        </a>
        <h2>{mod.name}</h2>
        <span>
          {mod.mount.kind === 'plate' ? 'Plate' : 'Belt Clip'} {mod.mount.grid}
        </span>
      </div>
      {/* FR-756: Focus order — palette → plate cells → placed attachments → action buttons → save → palette */}
      <div class="module-editor-page__layout">
        <aside class="module-editor-page__palette">
          <Palette
            attachments={[]}
            onSelect={(slug, variantId) => {
              store.dispatch({
                type: 'placeAttachment',
                moduleId: mod.id,
                placement: {
                  attachmentSlug: slug,
                  variantId,
                  originCell: { row: 0, col: 0 },
                  rotation: 0,
                },
              });
            }}
          />
        </aside>
        <main class="module-editor-page__editor">
          <PlateEditor
            mount={mod.mount}
            moduleId={mod.id}
            attachments={[]}
            placements={mod.attachments}
            dispatch={(action) => store.dispatch(action)}
          />
        </main>
      </div>
      <div class="module-editor-page__actions">
        <UndoRedoToolbar
          canUndo={store.canUndo}
          canRedo={store.canRedo}
          onUndo={() => store.undo()}
          onRedo={() => store.redo()}
        />
      </div>
    </div>
  );
}
