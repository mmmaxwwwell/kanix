import { useMemo } from 'preact/hooks';
import type { Plate, BeltClip } from '../../lib/editor/types';
import { EditorStore } from '../../lib/editor/store';
import Gallery from './Gallery';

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
 */
export default function GalleryPage({ plates, beltClips }: GalleryPageProps) {
  const store = useMemo(() => new EditorStore(), []);

  return (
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
  );
}
