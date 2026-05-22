import { useMemo } from 'preact/hooks';
import type { Plate, BeltClip } from '../../lib/editor/types';
import { EditorStore } from '../../lib/editor/store';
import { useUrlHydration } from '../../lib/share/url-hydration';
import Gallery from './Gallery';
import SharedConfigBanner from './SharedConfigBanner';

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
 * FR-603: If ?config= is present, decodes via decode.ts and shows
 * a prompt to save (NOT auto-saving).
 * FR-604: If decoding fails, shows a corruption banner with "Clear" action.
 */
export default function GalleryPage({ plates, beltClips }: GalleryPageProps) {
  const store = useMemo(() => new EditorStore(), []);
  const { state: hydrationState, clearConfigParam } = useUrlHydration();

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
        onOpenBelt={(slug) => {
          // Store the belt slug in the URL for refresh persistence
          const url = new URL(window.location.href);
          url.searchParams.set('belt', slug);
          window.history.replaceState(null, '', url.toString());
          store.loadBelt(slug);
        }}
        onOpenModule={(moduleId) => {
          // Navigate to the module editor page
          const base = import.meta.env.BASE_URL;
          window.location.href = `${base}belt-editor/new/?moduleId=${encodeURIComponent(moduleId)}`;
        }}
        onNewBelt={(belt) => {
          store.saveBelt(belt);
        }}
        onNewModule={(module) => {
          store.saveModule(module);
          // Navigate to edit the new module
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
      />
    </>
  );
}
