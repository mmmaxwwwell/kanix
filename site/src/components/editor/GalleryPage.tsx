import { useMemo, useEffect } from 'preact/hooks';
import { useSignal, type Signal } from '@preact/signals';
import type { Module } from '../../lib/editor/types';
import type { Plate, BeltClip, ImportSelection, ImportEntryResult, Attachment as EditorAttachment } from '../../lib/editor/types';
import type { Action } from '../../lib/editor/actions';
import { EditorStore } from '../../lib/editor/store';
import { useUrlHydration } from '../../lib/share/url-hydration';
import Gallery from './Gallery';
import SharedConfigBanner from './SharedConfigBanner';
import ImportExportDialog from './ImportExportDialog';

/**
 * Attachment picker modal for the belt-editor view. Fires when the user hits
 * "+ Attachment" on a bubble; picks dispatch through the GalleryPage handler
 * that appends the placement to the target module.
 */
function BeltViewAttachmentPickerModal({
  attachments,
  moduleId,
  search,
  onPick,
  onClose,
}: {
  attachments: EditorAttachment[];
  moduleId: string;
  search: Signal<string>;
  onPick: (slug: string, variantId?: string) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const q = search.value.toLowerCase().trim();
  const items = attachments
    .filter((a) => a.slug !== 'kanix-plate' && !a.noModel)
    .filter((a) => !q || a.name.toLowerCase().includes(q));
  return (
    <div class="gallery__dialog-backdrop" role="presentation" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Add attachment"
        class="gallery__dialog gallery__dialog--wide"
        onClick={(e) => e.stopPropagation()}
      >
        <h3>Add attachment</h3>
        <p class="gallery__dialog-hint">To module <code>{moduleId}</code></p>
        <input
          type="search"
          placeholder="Search attachments…"
          value={search.value}
          onInput={(e) => { search.value = (e.target as HTMLInputElement).value; }}
        />
        <div class="gallery__attachment-grid" role="listbox" aria-label="Attachments">
          {items.length === 0 && (
            <p class="gallery__attachment-empty">No attachments match "{search.value}".</p>
          )}
          {items.flatMap((a) => {
            if (a.variants && a.variants.length > 0) {
              return a.variants.map((v) => (
                <button
                  key={`${a.slug}/${v.id}`}
                  type="button"
                  class="gallery__attachment-card"
                  onClick={() => onPick(a.slug, v.id)}
                >
                  <span class="gallery__attachment-name">{a.name}</span>
                  <span class="gallery__attachment-variant">{v.label}</span>
                </button>
              ));
            }
            return [
              <button
                key={a.slug}
                type="button"
                class="gallery__attachment-card"
                onClick={() => onPick(a.slug)}
              >
                <span class="gallery__attachment-name">{a.name}</span>
              </button>,
            ];
          })}
        </div>
        <div class="gallery__dialog-actions">
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/** Module picker for the "+ Module" flow on the belt-editor view. */
function BeltViewModulePickerModal({
  modules,
  search,
  onPick,
  onClose,
}: {
  modules: Module[];
  search: Signal<string>;
  onPick: (moduleId: string) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const q = search.value.toLowerCase().trim();
  const items = modules.filter((m) => !q || m.name.toLowerCase().includes(q));
  return (
    <div class="gallery__dialog-backdrop" role="presentation" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Add module to belt"
        class="gallery__dialog gallery__dialog--wide"
        onClick={(e) => e.stopPropagation()}
      >
        <h3>Add module to belt</h3>
        <p class="gallery__dialog-hint">Pick a module — you'll then choose the belt angle.</p>
        <input
          type="search"
          placeholder="Search modules…"
          value={search.value}
          onInput={(e) => { search.value = (e.target as HTMLInputElement).value; }}
        />
        {(() => {
          const blanks = items.filter((m) => m.id.startsWith('stock-blank-'));
          const rest = items.filter((m) => !m.id.startsWith('stock-blank-'));
          return (
            <div class="gallery__modal-body">
              {blanks.length > 0 && (
                <div role="group" aria-label="Blank plates">
                  <div class="gallery__group-label">Blank plates</div>
                  <div class="gallery__attachment-grid" role="listbox" aria-label="Blank plates">
                    {blanks.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        class="gallery__attachment-card"
                        onClick={() => onPick(m.id)}
                      >
                        <span class="gallery__attachment-name">{m.name}</span>
                        {m.mount && (
                          <span class="gallery__attachment-variant">
                            {m.mount.kind === 'plate' ? 'Plate' : 'Clip'} {m.mount.grid} · empty
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {rest.length > 0 && (
                <div role="group" aria-label="Modules">
                  <div class="gallery__group-label">Modules</div>
                  <div class="gallery__attachment-grid" role="listbox" aria-label="Modules">
                    {rest.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        class="gallery__attachment-card"
                        onClick={() => onPick(m.id)}
                      >
                        <span class="gallery__attachment-name">{m.name}</span>
                        {m.mount && (
                          <span class="gallery__attachment-variant">
                            {m.mount.kind === 'plate' ? 'Plate' : 'Clip'} {m.mount.grid} · {m.attachments.length} attachment{m.attachments.length === 1 ? '' : 's'}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {items.length === 0 && (
                <p class="gallery__attachment-empty">No compatible modules found.</p>
              )}
            </div>
          );
        })()}
        <div class="gallery__dialog-actions">
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export interface GalleryPageProps {
  /** Plate registry (serialized from server-side Astro frontmatter). */
  plates: Plate[];
  /** Belt-clip registry (serialized from server-side Astro frontmatter). */
  beltClips: BeltClip[];
  /** Attachments with holes populated, from `attachments-with-holes.ts`. */
  attachments: EditorAttachment[];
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
export default function GalleryPage({ plates, beltClips, attachments }: GalleryPageProps) {
  const store = useMemo(() => new EditorStore(), []);
  const { state: hydrationState, clearConfigParam } = useUrlHydration();

  // Expose the store for e2e tests so specs can drive dispatch/save without
  // simulating drag pointer physics. No-op in production consumers.
  useEffect(() => {
    (window as unknown as { __editorStore?: EditorStore }).__editorStore = store;
  }, [store]);

  /** Slug of the belt currently open in the editor (null = gallery view). */
  const activeBeltSlug = useSignal<string | null>(null);
  /**
   * Top-level view mode. `null` shows the chooser (Edit Belts / Edit Modules
   * split screen). `'belts'` and `'modules'` show the focused gallery
   * column. Persisted via `?view=` in the URL so browser back works.
   */
  const view = useSignal<'belts' | 'modules' | null>(null);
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
  /** Belt-view modals + state. */
  const addAttachmentTargetModuleId = useSignal<string | null>(null);
  const showAddModuleToBelt = useSignal(false);
  const attachmentSearch = useSignal('');
  const moduleSearch = useSignal('');
  /**
   * Pending placement state. When set, the module has been picked from the
   * "add module to belt" modal and is waiting for a click on the belt ring
   * to lock the angle. A crosshair overlay + hint appears while pending.
   */
  const pendingBeltModuleId = useSignal<string | null>(null);
  const pendingBeltModuleName = useSignal<string>('');

  // Listen for + attachment events fired by BeltLayoutPanel's client script.
  useEffect(() => {
    function onAdd(e: Event) {
      const detail = (e as CustomEvent<{ moduleId?: string }>).detail;
      if (detail?.moduleId) addAttachmentTargetModuleId.value = detail.moduleId;
    }
    document.addEventListener('belt-panel:add-attachment', onAdd);
    return () => document.removeEventListener('belt-panel:add-attachment', onAdd);
  }, []);

  // Click-to-place on the belt ring while a module placement is pending.
  // Live preview: a pulsing dot follows the cursor around the ring at the
  // angle closest to the pointer so the user sees where the click will land.
  useEffect(() => {
    if (!pendingBeltModuleId.value) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        pendingBeltModuleId.value = null;
      }
    }
    /**
     * Convert a client-space pointer to a belt angle. Returns null when the
     * pointer isn't over an active belt SVG. Belt center at (50,50) in the
     * SVG's intrinsic 100x100 viewBox.
     */
    function pointerAngle(clientX: number, clientY: number): { svg: SVGSVGElement; deg: number } | null {
      // Find the visible belt SVG (there may be desktop + mobile variants;
      // only one is visible at a time).
      const svgs = document.querySelectorAll<SVGSVGElement>(
        '.belt-panel-container:not([hidden]) svg.belt-svg',
      );
      let bestSvg: SVGSVGElement | null = null;
      let bestDist2 = Infinity;
      for (const svg of Array.from(svgs)) {
        const r = svg.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dx = clientX - cx;
        const dy = clientY - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDist2) {
          bestDist2 = d2;
          bestSvg = svg;
        }
      }
      if (!bestSvg) return null;
      const rect = bestSvg.getBoundingClientRect();
      const px = ((clientX - rect.left) / rect.width) * 100;
      const py = ((clientY - rect.top) / rect.height) * 100;
      const dx = px - 50;
      const dy = py - 50;
      const rad = Math.atan2(dx, -dy);
      let deg = Math.round((rad * 180) / Math.PI);
      if (deg < 0) deg += 360;
      return { svg: bestSvg, deg };
    }
    function ensurePreviewDot(svg: SVGSVGElement): SVGCircleElement {
      let dot = svg.querySelector<SVGCircleElement>('circle[data-preview-dot]');
      if (!dot) {
        dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('r', '3.2');
        dot.setAttribute('fill', '#f59e0b');
        dot.setAttribute('fill-opacity', '0.9');
        dot.setAttribute('stroke', '#f59e0b');
        dot.setAttribute('stroke-width', '1.4');
        dot.setAttribute('stroke-dasharray', '1.4 1');
        dot.setAttribute('data-preview-dot', '');
        svg.appendChild(dot);
      }
      return dot;
    }
    function onMove(e: PointerEvent) {
      const result = pointerAngle(e.clientX, e.clientY);
      if (!result) return;
      const { svg, deg } = result;
      const rad = (deg * Math.PI) / 180;
      const cx = 50 + 38 * Math.sin(rad);
      const cy = 50 - 38 * Math.cos(rad);
      const dot = ensurePreviewDot(svg);
      dot.setAttribute('cx', cx.toFixed(3));
      dot.setAttribute('cy', cy.toFixed(3));
      dot.dataset.angle = String(deg);
    }
    function onClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      const svg = target?.closest('svg.belt-svg') as SVGSVGElement | null;
      if (!svg) return;
      e.preventDefault();
      e.stopPropagation();
      const result = pointerAngle(e.clientX, e.clientY);
      if (!result) return;
      const mid = pendingBeltModuleId.value!;
      pendingBeltModuleId.value = null;
      handleAddModuleToBelt(mid, result.deg);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('click', onClick, { capture: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('click', onClick, { capture: true });
      // Clean up any preview dots left behind.
      document
        .querySelectorAll<SVGCircleElement>('svg.belt-svg circle[data-preview-dot]')
        .forEach((el) => el.remove());
    };
  }, [pendingBeltModuleId.value]);

  /** Dispatch an addAttachment to a module and persist it. */
  function handleAddAttachmentToModule(moduleId: string, slug: string, variantId?: string) {
    const target = store.state.value.modules.find((m) => m.id === moduleId)
      ?? store.allModules.value.find((m) => m.id === moduleId);
    if (!target) return;
    const updated = {
      ...target,
      attachments: [
        ...target.attachments,
        { attachmentSlug: slug, variantId, originCell: { row: 0, col: 0 }, rotation: 0 },
      ],
    };
    store.state.value = {
      ...store.state.value,
      modules: store.state.value.modules.some((m) => m.id === moduleId)
        ? store.state.value.modules.map((m) => (m.id === moduleId ? updated : m))
        : [...store.state.value.modules, updated],
    };
    store.saveModule(updated);
    renderTick.value += 1;

    // Also inject a chip into every belt-row that references this module so
    // the pre-rendered BeltLayoutPanel reflects the added attachment without
    // a page reload.
    const att = attachments.find((a) => a.slug === slug);
    const attName = att
      ? variantId && att.variants
        ? `${att.name} — ${att.variants.find((v) => v.id === variantId)?.label ?? variantId}`
        : att.name
      : slug;
    document
      .querySelectorAll<HTMLElement>(`.belt-row[data-module-id='${moduleId}']`)
      .forEach((row) => {
        let ul = row.querySelector('ul');
        if (!ul) {
          // No attachment list yet — insert one before the + button.
          const details = row.querySelector<HTMLElement>('.flex.flex-col.gap-1.min-w-0.mt-1')
            ?? row.querySelector<HTMLElement>('[data-attachments-container]');
          if (!details) return;
          ul = document.createElement('ul');
          ul.className = 'flex flex-col gap-1';
          const addBtn = details.querySelector('button[data-belt-action="add-attachment"]');
          if (addBtn) details.insertBefore(ul, addBtn);
          else details.appendChild(ul);
        }
        const li = document.createElement('li');
        li.className = 'flex items-center gap-1 text-[0.72rem] text-neutral-300';
        li.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500/70 shrink-0" aria-hidden="true"></span><span class="truncate">${attName}</span>`;
        ul.appendChild(li);
      });

    // Ask the panel to redraw traces in case bubble sizing changed.
    document.dispatchEvent(new CustomEvent('belt-panel:redraw'));
  }

  /**
   * Add a module to the belt at the given angle.
   *
   * The panel HTML is baked at build time, so we can't rely on Astro to re-
   * render for a user-added module. Instead we:
   *   1. Dispatch to the store + save (belt persists to localStorage).
   *   2. Construct a bubble DOM subtree + ring dot that mirrors what
   *      BeltLayoutPanel.astro emits, and inject them into the live panel.
   *   3. Kick every stage so its trace-line ResizeObserver redraws.
   */
  function handleAddModuleToBelt(moduleId: string, angleDeg: number) {
    store.dispatch({
      type: 'placeSlot',
      slot: { kind: 'single', moduleId, angleDeg },
    });
    store.save();
    renderTick.value += 1;

    const mod = store.allModules.value.find((m) => m.id === moduleId);
    if (!mod) return;

    // One bubble idx per addition; unique enough for the layout routing not to
    // collide with the SSR-baked ones (which use 0..N-1). Start at 1000 so we
    // never overlap.
    const bubbleIdx = 1000 + store.state.value.belt.slots.length;
    const slotIdx = store.state.value.belt.slots.length - 1;

    const rad = (angleDeg * Math.PI) / 180;
    const cx = 50 + 38 * Math.sin(rad);
    const cy = 50 - 38 * Math.cos(rad);
    const side: 'left' | 'right' = Math.sin(rad) >= 0 ? 'right' : 'left';

    document.querySelectorAll<HTMLElement>('.belt-panel-container').forEach((panel) => {
      // Only inject into the active container.
      if (panel.hidden) return;

      // Add a ring dot to every belt SVG in this container (desktop + mobile).
      panel.querySelectorAll<SVGSVGElement>('svg.belt-svg').forEach((svg) => {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('cx', cx.toFixed(3));
        c.setAttribute('cy', cy.toFixed(3));
        c.setAttribute('r', '2.4');
        c.setAttribute('fill', '#f59e0b');
        c.dataset.dotIdx = String(bubbleIdx);
        svg.appendChild(c);
      });

      // Build the bubble node (desktop only — mobile stages are optional).
      const stage = panel.querySelector<HTMLElement>('[data-stage]');
      if (!stage) return;
      const bubbleColumn = stage.querySelector<HTMLElement>(
        side === 'left'
          ? '.belt-layout-stage > div:first-child'
          : '.belt-layout-stage > div:last-child',
      );
      if (!bubbleColumn) return;

      const bubble = document.createElement('div');
      bubble.className =
        'belt-bubble relative z-10 flex flex-col gap-2 rounded-xl bg-neutral-900 border border-amber-500/40 p-3 shadow-md w-full';
      bubble.dataset.bubbleIdx = String(bubbleIdx);
      bubble.dataset.bubbleSide = side;

      // Bubble header — plate grid, +, edit, delete. Mirrors what
      // BeltLayoutPanel.astro emits so click delegation catches these too.
      const plateGridLabel = mod.mount?.grid ?? 'Plate';
      const editHref = `${import.meta.env.BASE_URL}belt-editor/new/?moduleId=${encodeURIComponent(mod.id)}`;
      const header = document.createElement('div');
      header.className = 'belt-bubble__header flex items-center justify-between gap-2 pb-2 border-b border-neutral-800';
      header.innerHTML =
        `<span class="text-[0.7rem] font-bold uppercase tracking-wider text-amber-500">${plateGridLabel}</span>` +
        '<div class="flex items-center gap-1">' +
        `<button type="button" data-belt-action="add-attachment" data-module-id="${mod.id}" class="p-1 rounded border border-amber-500/40 text-amber-500 hover:bg-amber-500/10 transition-colors" aria-label="Add attachment" title="Add attachment">` +
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>' +
        '</button>' +
        `<a href="${editHref}" class="p-1 rounded text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 transition-colors" aria-label="Edit module" title="Edit module">` +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>' +
        '</a>' +
        `<button type="button" data-belt-action="remove-cluster" data-slot-indices="${slotIdx}" class="p-1 rounded text-neutral-400 hover:text-red-400 hover:bg-neutral-800 transition-colors" aria-label="Delete plate" title="Delete plate">` +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6"></path></svg>' +
        '</button>' +
        '</div>';
      bubble.appendChild(header);

      const row = document.createElement('div');
      row.className = `belt-row flex items-center gap-2${side === 'left' ? ' flex-row-reverse' : ''}`;
      row.dataset.slotIdx = String(slotIdx);
      row.dataset.moduleId = mod.id;

      // Preview placeholder (matches BeltLayoutPanel's N/A tile when no stl).
      const preview = document.createElement('div');
      preview.className =
        'belt-layout-preview shrink-0 rounded-md bg-neutral-950 border border-neutral-800 flex items-center justify-center text-neutral-600 text-xs w-12 h-12 sm:w-14 sm:h-14';
      preview.textContent = 'N/A';

      const link = document.createElement('a');
      link.href = `${import.meta.env.BASE_URL}belt-editor/new/?moduleId=${encodeURIComponent(mod.id)}`;
      link.className = `text-sm text-white hover:text-amber-400 transition-colors leading-tight${side === 'left' ? ' text-right' : ''} min-w-0`;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'text-sm text-white leading-tight';
      nameSpan.textContent = mod.name;
      link.appendChild(nameSpan);

      // Attachment list below the module name — no per-row + or edit/remove
      // (bubble header owns those).
      let attList: HTMLUListElement | null = null;
      if (mod.attachments.length > 0) {
        attList = document.createElement('ul');
        attList.className = 'flex flex-col gap-1 min-w-0 mt-1';
        for (const p of mod.attachments) {
          const att = attachments.find((a) => a.slug === p.attachmentSlug);
          const attName = att
            ? p.variantId && att.variants
              ? `${att.name} — ${att.variants.find((v) => v.id === p.variantId)?.label ?? p.variantId}`
              : att.name
            : p.attachmentSlug;
          const li = document.createElement('li');
          li.className = 'flex items-center gap-1 text-[0.72rem] text-neutral-300';
          li.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500/70 shrink-0" aria-hidden="true"></span><span class="truncate">${attName}</span>`;
          attList.appendChild(li);
        }
      }

      row.appendChild(preview);
      row.appendChild(link);
      if (attList) row.appendChild(attList);
      bubble.appendChild(row);
      bubble.dataset.bubbleAngle = String(angleDeg > 180 ? angleDeg - 360 : angleDeg);

      // Insert in sort order: right column ascending by angle (0..180), left
      // column descending by angle (-180..0). Matches BeltLayoutPanel's own
      // ordering.
      const siblings = Array.from(
        bubbleColumn.querySelectorAll<HTMLElement>('.belt-bubble'),
      );
      const newAngle = Number(bubble.dataset.bubbleAngle);
      const cmp = (a: number, b: number) => (side === 'right' ? a - b : b - a);
      const insertBefore = siblings.find((el) => {
        const sibAngle = Number(el.dataset.bubbleAngle);
        return cmp(newAngle, sibAngle) < 0;
      });
      if (insertBefore) bubbleColumn.insertBefore(bubble, insertBefore);
      else bubbleColumn.appendChild(bubble);
    });

    // Ask the panel script to reroute traces through the new layout.
    document.dispatchEvent(new CustomEvent('belt-panel:redraw'));
  }

  // Check URL for ?belt= and ?view= params on first render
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
    const viewParam = url.searchParams.get('view');
    if (viewParam === 'belts' || viewParam === 'modules') {
      view.value = viewParam;
    }
  }

  function chooseView(next: 'belts' | 'modules' | null) {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set('view', next);
    else url.searchParams.delete('view');
    window.history.replaceState(null, '', url.toString());
    view.value = next;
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

  // When a belt is loaded, reveal the pre-rendered editable BeltLayoutPanel
  // matching this slug. This runs every render (via useEffect below) so
  // navigating to/from the belt view swaps visibility correctly.
  useEffect(() => {
    const slot = document.getElementById('belt-panel-slot');
    if (slot) {
      slot.querySelectorAll<HTMLElement>('[data-active-belt-slug]').forEach((el) => {
        const match = activeBeltSlug.value !== null && el.dataset.activeBeltSlug === activeBeltSlug.value;
        el.hidden = !match;
      });
    }
    // Toggle a data attribute on <main> so CSS can widen the container and
    // hide the landing heading while a belt is loaded.
    const main = document.getElementById('main');
    if (main) main.dataset.beltViewActive = activeBeltSlug.value !== null ? 'true' : 'false';
  }, [activeBeltSlug.value]);

  useEffect(() => {
    const main = document.getElementById('main');
    if (main) {
      main.dataset.pendingPlacement = pendingBeltModuleId.value ? 'true' : 'false';
    }
  }, [pendingBeltModuleId.value]);

  // Belt editor view (FR-400..FR-405)
  if (activeBeltSlug.value !== null) {
    // Force read of renderTick to subscribe to dispatch updates
    void renderTick.value;
    const belt = store.state.value.belt;
    const isPreset = store.isSystemBelt(activeBeltSlug.value);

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
            class="belt-editor-view__add-module"
            onClick={() => { showAddModuleToBelt.value = true; }}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Module
          </button>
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
        {!isPreset && (
          <p class="belt-editor-view__loading">
            User-created belts don't have a pre-rendered layout yet — this belt is
            live in the store but the belt-editor visual only ships with the four
            preset belts for now.
          </p>
        )}
        {addAttachmentTargetModuleId.value && (
          <BeltViewAttachmentPickerModal
            attachments={attachments}
            moduleId={addAttachmentTargetModuleId.value}
            search={attachmentSearch}
            onPick={(slug, variantId) => {
              const mid = addAttachmentTargetModuleId.value!;
              addAttachmentTargetModuleId.value = null;
              handleAddAttachmentToModule(mid, slug, variantId);
            }}
            onClose={() => { addAttachmentTargetModuleId.value = null; }}
          />
        )}
        {showAddModuleToBelt.value && (
          <BeltViewModulePickerModal
            modules={store.allModules.value.filter(
              (m) => m.mount && !m.id.startsWith('mod-') && m.mount.beltWidth === belt.width,
            )}
            search={moduleSearch}
            onPick={(mid) => {
              const source = store.allModules.value.find((mm) => mm.id === mid);
              showAddModuleToBelt.value = false;
              if (!source) return;
              // Blank plates aren't things the user places on the belt with
              // click-to-place — they haven't designed the module yet. Copy
              // the plate into a fresh user module and bounce them to the
              // module editor to add attachments. When they come back, the
              // finished module will appear in the picker as an actual thing
              // to place.
              if (source.id.startsWith('stock-blank-')) {
                const newId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
                const gridLabel = source.mount?.grid ?? 'Plate';
                const copy = {
                  ...source,
                  id: newId,
                  name: `New ${gridLabel} Module`,
                };
                store.saveModule(copy);
                const base = import.meta.env.BASE_URL;
                window.location.href = `${base}belt-editor/new/?moduleId=${encodeURIComponent(newId)}`;
                return;
              }
              // Stock or user module with attachments → click-to-place flow.
              pendingBeltModuleId.value = mid;
              pendingBeltModuleName.value = source.name ?? 'Module';
            }}
            onClose={() => { showAddModuleToBelt.value = false; }}
          />
        )}
        {pendingBeltModuleId.value && (
          <div class="belt-editor-view__placement-hint" role="status" aria-live="polite">
            Click the belt to place <strong>{pendingBeltModuleName.value}</strong> · Esc to cancel
          </div>
        )}
      </div>
    );
  }

  const beltCount = store.allBelts.value.length;
  const moduleCount = store.allModules.value.filter(
    (m) => m.mount && !m.id.startsWith('mod-'),
  ).length;

  // Top-level chooser: two big buttons that route into a focused view.
  if (view.value === null) {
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
        <div class="editor-chooser" role="group" aria-label="Choose editor">
          <button
            type="button"
            class="editor-chooser__card"
            onClick={() => chooseView('belts')}
          >
            <span class="editor-chooser__title">Edit Belts</span>
            <span class="editor-chooser__meta">
              {beltCount} belt{beltCount === 1 ? '' : 's'} in your library
            </span>
            <span class="editor-chooser__hint">
              Compose modules around a duty belt, set angles, save presets.
            </span>
          </button>
          <button
            type="button"
            class="editor-chooser__card"
            onClick={() => chooseView('modules')}
          >
            <span class="editor-chooser__title">Edit Modules</span>
            <span class="editor-chooser__meta">
              {moduleCount} module{moduleCount === 1 ? '' : 's'} in your library
            </span>
            <span class="editor-chooser__hint">
              Design a plate and drop attachments onto it in a 3D viewport.
            </span>
          </button>
        </div>
      </>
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
      <div class="gallery__view-header">
        <button
          type="button"
          class="gallery__view-back"
          onClick={() => chooseView(null)}
        >
          &larr; Choose editor
        </button>
        <span class="gallery__view-title">
          {view.value === 'belts' ? 'Edit Belts' : 'Edit Modules'}
        </span>
      </div>
      <Gallery
        plates={plates}
        beltClips={beltClips}
        attachments={attachments}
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
        view={view.value}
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
