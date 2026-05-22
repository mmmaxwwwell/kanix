import { useMemo } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import type { Plate, BeltClip, ImportSelection, ImportEntryResult } from '../../lib/editor/types';
import type { Action } from '../../lib/editor/actions';
import { EditorStore } from '../../lib/editor/store';
import { useUrlHydration } from '../../lib/share/url-hydration';
import Gallery from './Gallery';
import SharedConfigBanner from './SharedConfigBanner';
import ImportExportDialog from './ImportExportDialog';

export interface GalleryPageProps {
  /** Plate registry (serialized from server-side Astro frontmatter). */
  plates: Plate[];
  /** Belt-clip registry (serialized from server-side Astro frontmatter). */
  beltClips: BeltClip[];
}

/**
 * Top-level Preact island for /belt-editor/ (index).
 * Creates an EditorStore and wires Gallery callbacks to it.
 * Navigation to the module editor is via URL (belt-editor/new?moduleId=…).
 *
 * When a belt is opened (via gallery card or "New Belt"), switches to the
 * belt editor view (FR-400..FR-405) with module library and angle scale.
 *
 * FR-603: If ?config= is present, decodes via decode.ts and shows
 * a prompt to save (NOT auto-saving).
 * FR-604: If decoding fails, shows a corruption banner with "Clear" action.
 */
export default function GalleryPage({ plates, beltClips }: GalleryPageProps) {
  const store = useMemo(() => new EditorStore(), []);
  const { state: hydrationState, clearConfigParam } = useUrlHydration();

  /** Slug of the belt currently open in the editor (null = gallery view). */
  const activeBeltSlug = useSignal<string | null>(null);
  /** Belt name being edited in the belt editor view. */
  const beltName = useSignal('');
  /** Toast message shown after save. */
  const toast = useSignal<string | null>(null);
  /** Import/Export dialog state. */
  const ieDialogOpen = useSignal(false);
  const ieDialogMode = useSignal<'export' | 'import'>('export');
  /** Lazily loaded BeltEditor component. */
  const BeltEditorComponent = useSignal<typeof import('./BeltEditor').default | null>(null);
  /** Render counter to force re-render after dispatch. */
  const renderTick = useSignal(0);

  // Check URL for ?belt= param on first render
  if (activeBeltSlug.value === null) {
    const url = new URL(window.location.href);
    const slug = url.searchParams.get('belt');
    if (slug && store.loadBelt(slug)) {
      activeBeltSlug.value = slug;
      beltName.value = store.state.value.belt.name;
      if (!BeltEditorComponent.value) {
        import('./BeltEditor').then((mod) => { BeltEditorComponent.value = mod.default; });
      }
    }
  }

  function openBeltEditor(slug: string) {
    const url = new URL(window.location.href);
    url.searchParams.set('belt', slug);
    window.history.replaceState(null, '', url.toString());
    store.loadBelt(slug);
    activeBeltSlug.value = slug;
    beltName.value = store.state.value.belt.name;
    if (!BeltEditorComponent.value) {
      import('./BeltEditor').then((mod) => { BeltEditorComponent.value = mod.default; });
    }
  }

  function handleBackToGallery() {
    const url = new URL(window.location.href);
    url.searchParams.delete('belt');
    window.history.replaceState(null, '', url.toString());
    activeBeltSlug.value = null;
  }

  function handleSaveBelt() {
    const currentBelt = store.state.value.belt;
    if (currentBelt.name !== beltName.value) {
      store.state.value = {
        ...store.state.value,
        belt: { ...currentBelt, name: beltName.value },
      };
    }
    store.save();
    toast.value = 'Belt saved';
    setTimeout(() => { toast.value = null; }, 3000);
  }

  function handleDispatch(action: Action) {
    store.dispatch(action);
    renderTick.value += 1;
  }

  function handleSaveSharedConfig() {
    if (hydrationState.status !== 'success') return;
    const { bundle } = hydrationState;
    for (const mod of bundle.modules) {
      store.saveModule(mod);
    }
    for (const belt of bundle.belts) {
      store.saveBelt(belt);
    }
    clearConfigParam();
  }

  function handleDiscardSharedConfig() {
    clearConfigParam();
  }

  function handleOpenExport() {
    ieDialogMode.value = 'export';
    ieDialogOpen.value = true;
  }

  function handleOpenImport() {
    ieDialogMode.value = 'import';
    ieDialogOpen.value = true;
  }

  function handleImport(selection: ImportSelection): ImportEntryResult[] {
    const results = store.applyImport(selection);
    const ok = results.filter((r) => r.success).length;
    const fail = results.filter((r) => !r.success).length;
    const parts: string[] = [];
    const mods = selection.modules.filter((m) => m.selected).length;
    const blts = selection.belts.filter((b) => b.selected).length;
    if (mods > 0) parts.push(`${mods} Module${mods !== 1 ? 's' : ''}`);
    if (blts > 0) parts.push(`${blts} Belt${blts !== 1 ? 's' : ''}`);
    const missing = results.filter((r) => r.error?.includes('missing')).length;
    let msg = `Imported ${parts.join(', ')}`;
    if (missing > 0) msg += ` (${missing} placement missing)`;
    if (fail > 0) msg += ` (${fail} failed)`;
    toast.value = msg;
    setTimeout(() => { toast.value = null; }, 5000);
    return results;
  }

  // Belt editor view (FR-400..FR-405)
  if (activeBeltSlug.value !== null) {
    const Editor = BeltEditorComponent.value;
    // Force read of renderTick to subscribe to dispatch updates
    void renderTick.value;
    const belt = store.state.value.belt;
    const allModules = store.allModules.value;

    return (
      <div class="belt-editor-view" data-belt-editor-view>
        <div class="belt-editor-view__header">
          <button
            type="button"
            class="belt-editor-view__back"
            onClick={handleBackToGallery}
          >
            Back to Gallery
          </button>
          <div class="belt-editor-view__name-field">
            <label htmlFor="belt-name-input" class="sr-only">Belt name</label>
            <input
              id="belt-name-input"
              type="text"
              class="belt-editor-view__name-input"
              value={beltName.value}
              onInput={(e) => { beltName.value = (e.target as HTMLInputElement).value; }}
              placeholder="Belt name"
            />
          </div>
          <span class="belt-editor-view__width-badge">{belt.width}mm</span>
          <button
            type="button"
            class="belt-editor-view__save"
            onClick={handleSaveBelt}
          >
            Save Belt
          </button>
        </div>
        {toast.value && (
          <div class="belt-editor-view__toast" role="status">
            {toast.value}
          </div>
        )}
        {Editor ? (
          <Editor
            belt={belt}
            modules={allModules}
            dispatch={handleDispatch}
          />
        ) : (
          <div class="belt-editor-view__loading">Loading editor…</div>
        )}
      </div>
    );
  }

  return (
    <>
      {hydrationState.status === 'success' && (
        <SharedConfigBanner
          kind="success"
          beltName={hydrationState.bundle.belts[0]?.name ?? 'Shared Config'}
          moduleCount={hydrationState.bundle.modules.length}
          onSave={handleSaveSharedConfig}
          onDiscard={handleDiscardSharedConfig}
        />
      )}
      {hydrationState.status === 'error' && (
        <SharedConfigBanner
          kind="error"
          message={hydrationState.message}
          onClear={handleDiscardSharedConfig}
        />
      )}
      <Gallery
        plates={plates}
        beltClips={beltClips}
        allBelts={store.allBelts}
        allModules={store.allModules}
        isSystemBelt={(slug) => store.isSystemBelt(slug)}
        isSystemModule={(id) => store.isSystemModule(id)}
        onOpenBelt={(slug) => openBeltEditor(slug)}
        onOpenModule={(moduleId) => {
          const base = import.meta.env.BASE_URL;
          window.location.href = `${base}belt-editor/new/?moduleId=${encodeURIComponent(moduleId)}`;
        }}
        onNewBelt={(belt) => {
          store.saveBelt(belt);
          openBeltEditor(belt.slug);
        }}
        onNewModule={(module) => {
          store.saveModule(module);
          const base = import.meta.env.BASE_URL;
          window.location.href = `${base}belt-editor/new/?moduleId=${encodeURIComponent(module.id)}`;
        }}
        onSaveModule={(module) => store.saveModule(module)}
        onSaveBelt={(belt) => store.saveBelt(belt)}
        onDeleteModule={(id) => store.deleteUserModule(id)}
        onDeleteBelt={(slug) => store.deleteUserBelt(slug)}
        onCopySystemModule={(id) => store.copySystemModule(id)}
        onResetPreset={(slug) => store.resetPreset(slug)}
        hasPresetOverride={(slug) => store.hasPresetOverride(slug)}
        onExport={handleOpenExport}
        onImport={handleOpenImport}
      />
      {toast.value && (
        <div class="gallery-page__toast" role="status">
          {toast.value}
        </div>
      )}
      <ImportExportDialog
        open={ieDialogOpen.value}
        mode={ieDialogMode.value}
        modules={store.allModules.value}
        belts={store.allBelts.value}
        onClose={() => { ieDialogOpen.value = false; }}
        onImport={handleImport}
      />
    </>
  );
}
