import { useMemo, useEffect } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { DndContext } from '@dnd-kit/core';
import { EditorStore } from '../../lib/editor/store';
import { useEditorKeyboardShortcuts } from '../../lib/editor/keyboard-shortcuts';
import ModuleEditor3D from './ModuleEditor3D';
import UndoRedoToolbar from './UndoRedoToolbar';
import type { Module, Attachment as EditorAttachment, AttachmentCategory, Plate } from '../../lib/editor/types';

/**
 * Tap-only attachment picker. Rendered as a modal above the 3D editor when
 * the user hits the "+" button. The user taps a card and the attachment is
 * placed on the plate; drag has no effect (that's what the drag-in-3D
 * interaction is for, once the item is on the grid).
 */
function AttachmentPickerModal({
  attachments,
  onPick,
  onClose,
}: {
  attachments: EditorAttachment[];
  onPick: (slug: string, variantId?: string) => void;
  onClose: () => void;
}) {
  const query = useSignal('');
  const categoryLabels: Record<AttachmentCategory, string> = {
    leash: 'Leash',
    carabiner: 'Carabiner',
    holster: 'Holster',
    pouch: 'Pouch',
    light: 'Light',
    clicker: 'Clicker',
    'bag-mount': 'Bag Mount',
    other: 'Other',
  };
  const categoryOrder: AttachmentCategory[] = [
    'leash',
    'carabiner',
    'holster',
    'pouch',
    'light',
    'clicker',
    'bag-mount',
    'other',
  ];

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  interface Row {
    key: string;
    label: string;
    slug: string;
    variantId?: string;
    category: AttachmentCategory;
  }
  const rows: Row[] = [];
  for (const a of attachments) {
    if (a.variants && a.variants.length > 0) {
      for (const v of a.variants) {
        rows.push({
          key: `${a.slug}/${v.id}`,
          label: `${a.name} — ${v.label}`,
          slug: a.slug,
          variantId: v.id,
          category: a.category,
        });
      }
    } else {
      rows.push({ key: a.slug, label: a.name, slug: a.slug, category: a.category });
    }
  }
  const q = query.value.toLowerCase().trim();
  const filtered = q ? rows.filter((r) => r.label.toLowerCase().includes(q)) : rows;
  const grouped = categoryOrder
    .map((cat) => ({
      category: cat,
      label: categoryLabels[cat],
      items: filtered.filter((r) => r.category === cat),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div
      class="module-editor-page__modal-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Add attachment"
        class="module-editor-page__modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="module-editor-page__modal-header">
          <h3>Add attachment</h3>
          <button
            type="button"
            class="module-editor-page__modal-close"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <input
          type="search"
          class="module-editor-page__modal-search"
          placeholder="Search attachments…"
          value={query.value}
          onInput={(e) => { query.value = (e.target as HTMLInputElement).value; }}
        />
        <div class="module-editor-page__modal-body">
          {grouped.map((g) => (
            <div key={g.category} role="group" aria-label={g.label}>
              <div class="module-editor-page__modal-group-label">{g.label}</div>
              <div class="module-editor-page__modal-group-grid">
                {g.items.map((row) => (
                  <button
                    key={row.key}
                    type="button"
                    class="module-editor-page__modal-card"
                    onClick={() => onPick(row.slug, row.variantId)}
                  >
                    <span class="module-editor-page__modal-card-name">{row.label}</span>
                    <span class="module-editor-page__modal-card-hint">Tap to place &rarr;</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {grouped.length === 0 && (
            <p class="module-editor-page__modal-empty">
              No attachments match "{query.value}".
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

interface ModuleEditorPageProps {
  /**
   * Editor-shaped attachments with `holes` populated from SCAD-derived
   * `.holes.json` sidecars. Built at server time in
   * `site/src/data/attachments-with-holes.ts` and passed in as a prop so
   * this client-only island doesn't drag `node:fs` into the browser
   * bundle.
   */
  attachments: EditorAttachment[];
  /**
   * Plate registry (loaded at server time from data/plates.ts). Passed as a
   * prop for the same node:fs reason as `attachments`. Used to power the
   * "change plate" dropdown.
   */
  plates: Plate[];
}

/**
 * Top-level Preact island for /belt-editor/new/.
 * Reads `moduleId` from URL search params to load an existing module
 * for editing. If no moduleId, shows a placeholder message directing
 * the user back to the gallery.
 */
export default function ModuleEditorPage({
  attachments: editorAttachments,
  plates,
}: ModuleEditorPageProps) {
  const store = useMemo(() => new EditorStore(), []);
  const rootRef = useEditorKeyboardShortcuts({ store });
  const activeModuleId = useSignal<string | null>(null);
  /** Force re-render after each dispatch so state changes propagate. */
  const renderTick = useSignal(0);
  /** Whether the "Add attachment" modal is open. */
  const showAddModal = useSignal(false);

  // Escape closes the modal.
  useEffect(() => {
    if (!showAddModal.value) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') showAddModal.value = false;
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showAddModal.value]);

  useEffect(() => {
    // Expose store for E2E tests (Playwright needs programmatic access to dispatch actions).
    (window as any).__editorStore = store;

    const params = new URLSearchParams(window.location.search);
    const moduleId = params.get('moduleId');
    if (moduleId) {
      const mod = store.allModules.value.find((m) => m.id === moduleId);
      if (mod) {
        // Load the module into the editor's live state so dispatches mutate
        // it (autosave then persists to userModules). Without this the module
        // sits in a UI-only signal and placeAttachment silently no-ops.
        store.state.value = { ...store.state.value, modules: [mod] };
        activeModuleId.value = mod.id;
      }
    }
  }, []);

  // Track dispatches — even though we don't read renderTick, the signal read
  // subscribes this render to store.state updates.
  void renderTick.value;
  const mod: Module | null = activeModuleId.value
    ? store.state.value.modules.find((m) => m.id === activeModuleId.value) ?? null
    : null;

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

  function handleDispatch(action: Parameters<typeof store.dispatch>[0]) {
    store.dispatch(action);
    renderTick.value += 1;
  }

  /** Currently supported plate options in the editor (38mm belt). */
  const supportedPlates = plates.filter(
    (p) => p.beltWidth === 38 && (p.grid === '3x2' || p.grid === '4x2'),
  );

  /** Swap the module's mount to a different plate. Preserves attachments. */
  function handleChangePlate(nextSlug: string) {
    if (!mod) return;
    const next = plates.find((p) => p.slug === nextSlug);
    if (!next) return;
    const updated: Module = { ...mod, mount: next };
    store.state.value = {
      ...store.state.value,
      modules: store.state.value.modules.map((m) => (m.id === mod.id ? updated : m)),
    };
    store.saveModule(updated);
    renderTick.value += 1;
  }

  /** Delete this module from the user library and return to the gallery. */
  function handleDeleteModule() {
    if (!mod) return;
    if (!confirm(`Delete "${mod.name}"? This can't be undone.`)) return;
    store.deleteUserModule(mod.id);
    const base = import.meta.env.BASE_URL;
    window.location.href = `${base}belt-editor/?view=modules`;
  }

  return (
    <div class="module-editor-page" ref={rootRef} tabIndex={-1}>
      <div class="module-editor-page__header">
        <a href={`${import.meta.env.BASE_URL}belt-editor/`}>
          &larr; Back to Gallery
        </a>
        <h2>{mod.name}</h2>
        {mod.mount?.kind === 'plate' && supportedPlates.length > 1 ? (
          <label class="module-editor-page__plate-picker">
            Plate
            <select
              value={mod.mount.slug}
              onChange={(e) => handleChangePlate((e.target as HTMLSelectElement).value)}
            >
              {supportedPlates.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.grid} · {p.beltWidth}mm × {p.thickness}mm
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span>
            {mod.mount
              ? `${mod.mount.kind === 'plate' ? 'Plate' : 'Belt Clip'} ${mod.mount.grid}`
              : 'No mount'}
          </span>
        )}
        <button
          type="button"
          class="module-editor-page__delete"
          aria-label="Delete module"
          title="Delete this module"
          onClick={handleDeleteModule}
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6" />
            <path d="M10 11v6" />
            <path d="M14 11v6" />
            <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
          </svg>
          Delete
        </button>
      </div>
      <DndContext>
        <div class="module-editor-page__stage">
          {mod.mount ? (
            <ModuleEditor3D
              mount={mod.mount}
              moduleId={mod.id}
              attachments={editorAttachments}
              placements={mod.attachments}
              dispatch={handleDispatch}
            />
          ) : (
            <p class="module-editor-page__no-mount">
              This module has no mount; there's nothing to edit in 3D.
            </p>
          )}
          {mod.mount && (
            <button
              type="button"
              class="module-editor-page__add-fab"
              aria-label="Add attachment"
              title="Add attachment"
              onClick={() => { showAddModal.value = true; }}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span class="module-editor-page__add-fab-label">Add attachment</span>
            </button>
          )}
        </div>
        {mod.mount && mod.attachments.length > 0 && (
          <div class="module-editor-page__placed" role="region" aria-label="Placed attachments">
            <div class="module-editor-page__placed-header">Placed</div>
            <ul class="module-editor-page__placed-list">
              {mod.attachments.map((p, i) => {
                const att = editorAttachments.find((a) => a.slug === p.attachmentSlug);
                const name = att?.name ?? p.attachmentSlug;
                const variantLabel = p.variantId && att?.variants
                  ? att.variants.find((v) => v.id === p.variantId)?.label
                  : undefined;
                return (
                  <li key={`placed-${i}`} class="module-editor-page__placed-item">
                    <span class="module-editor-page__placed-name">
                      {name}{variantLabel ? ` — ${variantLabel}` : ''}
                    </span>
                    <span class="module-editor-page__placed-cell">
                      cell {p.originCell.col + 1},{p.originCell.row + 1}
                    </span>
                    <button
                      type="button"
                      class="module-editor-page__placed-remove"
                      aria-label={`Remove ${name}`}
                      title="Remove attachment"
                      onClick={() => handleDispatch({
                        type: 'removeAttachment',
                        moduleId: mod.id,
                        index: i,
                        placement: p,
                      })}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {showAddModal.value && (
          <AttachmentPickerModal
            attachments={editorAttachments}
            onPick={(slug, variantId) => {
              handleDispatch({
                type: 'placeAttachment',
                moduleId: mod.id,
                placement: {
                  attachmentSlug: slug,
                  variantId,
                  originCell: { row: 0, col: 0 },
                  rotation: 0,
                },
              });
              showAddModal.value = false;
            }}
            onClose={() => { showAddModal.value = false; }}
          />
        )}
      </DndContext>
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
