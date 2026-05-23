/**
 * EditorIsland — Preact island that hydrates over the static
 * BeltLayoutPanel.astro content (FR-651).
 *
 * Usage in Astro pages:
 *   <EditorIsland client:idle belt={belt} modules={modules} />
 *   <EditorIsland client:load belt={belt} modules={modules} />  // when ?config= is present (R11)
 *
 * Without a `client:*` directive this component is never hydrated,
 * producing a read-only embed (FR-652). When JS fails, the static
 * SSG view from BeltLayoutPanel.astro stays functional (FR-653).
 *
 * Uses the SAME printList / hardwareList generators from T021/T022
 * so there is no duplicate logic between editor and SSG render (FR-704).
 */
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Belt, Module, HoleSpec } from '../../lib/editor/types';
import type { Action } from '../../lib/editor/actions';
import { apply } from '../../lib/editor/actions';

export interface EditorIslandProps {
  belt: Belt;
  modules: Module[];
  attachmentRegistry?: Map<string, { holes: HoleSpec[]; variants?: Array<{ id: string; holes: HoleSpec[] }> }>;
}

/** Detect server-side rendering (no DOM available). */
const isServer = typeof document === 'undefined';

export default function EditorIsland({ belt: initialBelt, modules: initialModules, attachmentRegistry }: EditorIslandProps) {
  // On the server, render an empty placeholder — the static
  // BeltLayoutPanel.astro provides the initial view (FR-650, FR-653).
  // DndKit's DndContext can't server-render with preact-render-to-string.
  if (isServer) {
    return <div class="editor-island" />;
  }

  const hydrated = useSignal(false);
  const belt = useSignal<Belt>(initialBelt);
  const modules = useSignal<Module[]>(initialModules);
  const BeltEditor = useSignal<typeof import('./BeltEditor').default | null>(null);

  // Lazy-load BeltEditor on the client to avoid SSR issues with DndKit.
  useEffect(() => {
    import('./BeltEditor').then((mod) => {
      BeltEditor.value = mod.default;
    });
  }, []);

  function dispatch(action: Action) {
    const state = apply({ modules: modules.value, belt: belt.value }, action);
    belt.value = state.belt;
    modules.value = state.modules;
  }

  // Hide the static SSG content once the editor component loads (FR-651).
  if (BeltEditor.value && !hydrated.value) {
    hydrated.value = true;
    requestAnimationFrame(() => {
      const panels = document.querySelectorAll<HTMLElement>('.belt-layout-panel');
      panels.forEach((panel) => {
        panel.style.display = 'none';
      });
    });
  }

  const Editor = BeltEditor.value;

  return (
    <div class="editor-island" data-editor-hydrated={hydrated.value ? '' : undefined}>
      {Editor && (
        <Editor
          belt={belt.value}
          modules={modules.value}
          dispatch={dispatch}
          attachmentRegistry={attachmentRegistry}
        />
      )}
    </div>
  );
}
