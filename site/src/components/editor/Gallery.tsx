import type { JSX } from 'preact';
import { useSignal } from '@preact/signals';
import type { ReadonlySignal } from '@preact/signals';
import type { Belt, Module, Mount, Plate, BeltClip, Attachment as EditorAttachment, AttachmentPlacement } from '../../lib/editor/types';

export interface GalleryProps {
  /** Plate registry (resolved server-side; node:fs cannot run in client bundles). */
  plates: Plate[];
  /** Belt-clip registry (resolved server-side; node:fs cannot run in client bundles). */
  beltClips: BeltClip[];
  /** Attachment registry (holes populated at build time). */
  attachments: EditorAttachment[];
  /** All belts (user + system merged). */
  allBelts: ReadonlySignal<Belt[]>;
  /** All modules (user + system merged). */
  allModules: ReadonlySignal<Module[]>;
  /** Check whether a belt slug is a system (bundled) preset. */
  isSystemBelt: (slug: string) => boolean;
  /** Check whether a module id is a system (bundled) module. */
  isSystemModule: (id: string) => boolean;
  /** Called when user selects a belt to open. */
  onOpenBelt?: (slug: string) => void;
  /** Called when user selects a module to open for editing. */
  onOpenModule?: (moduleId: string) => void;
  /** Called when user creates a new belt via the "New Belt" action. */
  onNewBelt?: (belt: Belt) => void;
  /** Called when user creates a new module via the "New Module" action. */
  onNewModule?: (module: Module) => void;
  /** Save a module to localStorage (FR-333). */
  onSaveModule?: (module: Module) => void;
  /** Save a belt to localStorage (FR-334). */
  onSaveBelt?: (belt: Belt) => void;
  /** Delete a user-saved module (FR-335). Returns true if deleted. */
  onDeleteModule?: (moduleId: string) => boolean;
  /** Delete a user-saved belt (FR-335). Returns true if deleted. */
  onDeleteBelt?: (slug: string) => boolean;
  /** Create a copy of a system module for editing (FR-336). Returns the copy's id. */
  onCopySystemModule?: (moduleId: string) => Module | null;
  /** Reset a preset belt to its bundled default (FR-504). */
  onResetPreset?: (slug: string) => boolean;
  /** Check if a system belt has a user-saved override. */
  hasPresetOverride?: (slug: string) => boolean;
  /** Called when user clicks "Validate now" on an unvalidated module (FR-283). */
  onValidateModule?: (moduleId: string) => Promise<boolean>;
  /**
   * Currently active belt height in mm (for compatibility filtering in the
   * New Module dialog). Parametric — historically 38 | 52 only, but any
   * positive value is possible now that Belt.width is a number.
   */
  activeBeltWidth?: number | null;
  /** Called when user clicks "Export". */
  onExport?: () => void;
  /** Called when user clicks "Import". */
  onImport?: () => void;
  /**
   * Which section(s) to show. `'belts'` and `'modules'` render only the
   * matching column; omitting the prop renders both (legacy behaviour).
   */
  view?: 'belts' | 'modules';
}

type MountKind = 'plate' | 'belt-clip';
type Grid = '3x2' | '4x2' | '3x3' | '4x3';

/**
 * Grids compatible with a given belt height per FR-150, FR-151.
 *
 * Belt height is parametric, but bundled mounts only exist for 38 and 52. A
 * custom-height belt returns no grids — the user has to design a mount at
 * that height before the New Module dialog can offer one.
 */
function compatibleGrids(beltWidth: number | null | undefined): Grid[] {
  if (beltWidth === 38) return ['3x2', '4x2'];
  if (beltWidth === 52) return ['3x3', '4x3'];
  if (beltWidth == null) return ['3x2', '4x2', '3x3', '4x3'];
  return [];
}

/** Available thicknesses for a plate given belt height per FR-152. */
function compatibleThicknesses(beltWidth: number): Array<5.3 | 6.5 | 12> {
  if (beltWidth === 38) return [5.3];
  if (beltWidth === 52) return [6.5, 12];
  return [];
}

/** Derive belt width from a grid per FR-150/FR-151. */
function beltWidthForGrid(grid: Grid): 38 | 52 {
  return grid.endsWith('2') ? 38 : 52;
}

/** Generate a simple unique id. */
function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function Gallery({
  plates,
  beltClips,
  attachments,
  allBelts,
  allModules,
  isSystemBelt,
  isSystemModule,
  onOpenBelt,
  onOpenModule,
  onNewBelt,
  onNewModule,
  onSaveModule,
  onSaveBelt,
  onDeleteModule,
  onDeleteBelt,
  onCopySystemModule,
  onValidateModule,
  onResetPreset,
  hasPresetOverride,
  activeBeltWidth,
  onExport,
  onImport,
  view,
}: GalleryProps) {
  /** Find the matching plate from the registry. */
  function findPlate(grid: Grid, thickness: number): Plate | undefined {
    return plates.find((p) => p.grid === grid && p.thickness === thickness);
  }

  /** Find the matching belt clip from the registry. */
  function findBeltClip(grid: Grid): BeltClip | undefined {
    const bw = beltWidthForGrid(grid);
    return beltClips.find((c) => c.grid === grid && c.beltWidth === bw);
  }

  const showNewBeltDialog = useSignal(false);
  const showNewModuleDialog = useSignal(false);
  /** Plate slug chosen in the New Module dialog. */
  const newModulePlateSlug = useSignal<string>('plate-3x2-38x5.3');
  /** Attachment slug (+ optional variantId) chosen for the initial placement. */
  const newModuleAttachmentSlug = useSignal<string>('');
  const newModuleAttachmentVariantId = useSignal<string | undefined>(undefined);
  /** Custom module name; empty = auto-fill from the attachment. */
  const newModuleName = useSignal<string>('');
  /** Attachment picker search filter. */
  const newModuleSearch = useSignal<string>('');
  /** Belt height in mm for the New Belt dialog. Parametric; 38 and 52 are quick-picks. */
  const newBeltWidth = useSignal<number>(38);
  const newModuleMountKind = useSignal<MountKind>('plate');
  const newModuleGrid = useSignal<Grid>('3x2');
  const newModuleThickness = useSignal<number>(5.3);
  const confirmDeleteBelt = useSignal<string | null>(null);
  const confirmDeleteModule = useSignal<string | null>(null);
  const confirmResetPreset = useSignal<string | null>(null);
  const validatingModuleId = useSignal<string | null>(null);

  async function handleValidateModule(moduleId: string) {
    if (!onValidateModule || validatingModuleId.value) return;
    validatingModuleId.value = moduleId;
    try {
      await onValidateModule(moduleId);
    } finally {
      validatingModuleId.value = null;
    }
  }

  function handleNewBelt() {
    const belt: Belt = {
      slug: `belt-${generateId()}`,
      name: 'New Belt',
      width: newBeltWidth.value,
      slots: [],
    };
    onNewBelt?.(belt);
    showNewBeltDialog.value = false;
  }

  /**
   * Only two plates are supported by the module editor's plate picker at the
   * moment — both 38mm belt. The New Module dialog reflects that constraint.
   */
  const supportedPlates = plates.filter(
    (p) => p.beltWidth === 38 && (p.grid === '3x2' || p.grid === '4x2'),
  );

  /** Resolve the currently-selected attachment record (may be undefined). */
  function currentAttachment(): EditorAttachment | undefined {
    if (!newModuleAttachmentSlug.value) return undefined;
    return attachments.find((a) => a.slug === newModuleAttachmentSlug.value);
  }

  function currentVariantLabel(): string | undefined {
    const att = currentAttachment();
    if (!att || !newModuleAttachmentVariantId.value) return undefined;
    return att.variants?.find((v) => v.id === newModuleAttachmentVariantId.value)?.label;
  }

  /** Auto-fill the module name from attachment name if the user hasn't typed one. */
  function autoName(): string {
    const att = currentAttachment();
    if (!att) return 'New Module';
    const variantLabel = currentVariantLabel();
    return variantLabel ? `${att.name} (${variantLabel})` : att.name;
  }

  function handleNewModule() {
    const plate = plates.find((p) => p.slug === newModulePlateSlug.value);
    if (!plate) return;
    const att = currentAttachment();
    if (!att) return;
    const placement: AttachmentPlacement = {
      attachmentSlug: att.slug,
      variantId: newModuleAttachmentVariantId.value,
      originCell: { row: 0, col: 0 },
      rotation: 0,
    };
    const module: Module = {
      id: generateId(),
      name: newModuleName.value.trim() || autoName(),
      mount: plate,
      attachments: [placement],
    };
    onNewModule?.(module);
    showNewModuleDialog.value = false;
    // Reset for next open.
    newModuleAttachmentSlug.value = '';
    newModuleAttachmentVariantId.value = undefined;
    newModuleName.value = '';
    newModuleSearch.value = '';
  }

  function handleDeleteBelt(slug: string) {
    onDeleteBelt?.(slug);
    confirmDeleteBelt.value = null;
  }

  function handleDeleteModule(moduleId: string) {
    onDeleteModule?.(moduleId);
    confirmDeleteModule.value = null;
  }

  function handleResetPreset(slug: string) {
    onResetPreset?.(slug);
    confirmResetPreset.value = null;
  }

  function handleOpenModule(moduleId: string) {
    if (isSystemModule(moduleId) && onCopySystemModule) {
      const copy = onCopySystemModule(moduleId);
      if (copy) {
        onOpenModule?.(copy.id);
        return;
      }
    }
    onOpenModule?.(moduleId);
  }

  const grids = compatibleGrids(activeBeltWidth);

  /** Reset grid/thickness when mount kind or active belt width changes. */
  function openNewModuleDialog() {
    const availableGrids = compatibleGrids(activeBeltWidth);
    newModuleGrid.value = availableGrids[0];
    const bw = beltWidthForGrid(availableGrids[0]);
    if (newModuleMountKind.value === 'plate') {
      const thicknesses = compatibleThicknesses(bw);
      newModuleThickness.value = thicknesses[0];
    }
    showNewModuleDialog.value = true;
  }

  function handleGridChange(grid: Grid) {
    newModuleGrid.value = grid;
    if (newModuleMountKind.value === 'plate') {
      const bw = beltWidthForGrid(grid);
      const thicknesses = compatibleThicknesses(bw);
      if (!thicknesses.includes(newModuleThickness.value as 5.3 | 6.5 | 12)) {
        newModuleThickness.value = thicknesses[0];
      }
    }
  }

  function handleMountKindChange(kind: MountKind) {
    newModuleMountKind.value = kind;
    // Re-validate grid compatibility
    const availableGrids = compatibleGrids(activeBeltWidth);
    if (!availableGrids.includes(newModuleGrid.value)) {
      newModuleGrid.value = availableGrids[0];
    }
    if (kind === 'plate') {
      const bw = beltWidthForGrid(newModuleGrid.value);
      const thicknesses = compatibleThicknesses(bw);
      newModuleThickness.value = thicknesses[0];
    }
  }

  const currentBeltWidth = beltWidthForGrid(newModuleGrid.value);
  const thicknesses = newModuleMountKind.value === 'plate'
    ? compatibleThicknesses(currentBeltWidth)
    : [];

  const showBelts = view !== 'modules';
  const showModules = view !== 'belts';

  return (
    <div class="gallery">
      {showBelts && (
      <section class="gallery__belts">
        <h2>Belts</h2>
        <ul class="gallery__list" role="list">
          {allBelts.value.map((belt) => (
            <li key={belt.slug} class="gallery__item">
              <button
                type="button"
                class="gallery__card"
                data-system={isSystemBelt(belt.slug) ? 'true' : undefined}
                onClick={() => onOpenBelt?.(belt.slug)}
              >
                <span class="gallery__card-name">{belt.name}</span>
                {isSystemBelt(belt.slug) && (
                  <span class="gallery__badge">Preset</span>
                )}
                <span class="gallery__card-meta">{belt.width}mm · {belt.slots.length} module{belt.slots.length !== 1 ? 's' : ''}</span>
                <span class="gallery__card-hint">Open belt &rarr;</span>
              </button>
              {!isSystemBelt(belt.slug) && (
                <button
                  type="button"
                  class="gallery__delete"
                  aria-label={`Delete ${belt.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    confirmDeleteBelt.value = belt.slug;
                  }}
                >
                  Delete
                </button>
              )}
              {hasPresetOverride?.(belt.slug) && (
                <button
                  type="button"
                  class="gallery__reset"
                  aria-label={`Reset ${belt.name} to original`}
                  onClick={(e) => {
                    e.stopPropagation();
                    confirmResetPreset.value = belt.slug;
                  }}
                >
                  Reset to Original
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          type="button"
          class="gallery__action"
          onClick={() => { showNewBeltDialog.value = true; }}
        >
          New Belt
        </button>
      </section>
      )}

      {showModules && (
      <section class="gallery__modules">
        <h2>Modules</h2>
        <ul class="gallery__list" role="list">
          {allModules.value
            .filter((m) => m.mount)
            // Belt-generated modules (mod-<beltslug>-<idx>) exist so slots
            // on preset belts resolve to a real Module; they aren't
            // user-facing recipes and shouldn't appear in the gallery.
            .filter((m) => !m.id.startsWith('mod-'))
            .map((mod) => (
            <li key={mod.id} class="gallery__item">
              <button
                type="button"
                class="gallery__card"
                data-system={isSystemModule(mod.id) ? 'true' : undefined}
                data-unvalidated={mod.validatedCollisions === false ? 'true' : undefined}
                onClick={() => handleOpenModule(mod.id)}
              >
                <span class="gallery__card-name">{mod.name}</span>
                {isSystemModule(mod.id) && (
                  <span class="gallery__badge">Preset</span>
                )}
                {mod.validatedCollisions === false && (
                  <span class="gallery__badge gallery__badge--warning">Unvalidated</span>
                )}
                <span class="gallery__card-meta">{mod.mount ? `${mod.mount.kind === 'plate' ? 'Plate' : 'Belt Clip'} ${mod.mount.grid}` : 'No mount'}</span>
                <span class="gallery__card-hint">Edit in 3D &rarr;</span>
              </button>
              {mod.validatedCollisions === false && onValidateModule && (
                <button
                  type="button"
                  class="gallery__validate"
                  aria-label={`Validate ${mod.name}`}
                  disabled={validatingModuleId.value === mod.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleValidateModule(mod.id);
                  }}
                >
                  {validatingModuleId.value === mod.id ? 'Validating…' : 'Validate now'}
                </button>
              )}
              {!isSystemModule(mod.id) && (
                <button
                  type="button"
                  class="gallery__delete"
                  aria-label={`Delete ${mod.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    confirmDeleteModule.value = mod.id;
                  }}
                >
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          type="button"
          class="gallery__action"
          onClick={openNewModuleDialog}
        >
          New Module
        </button>
      </section>
      )}

      <section class="gallery__io">
        <button
          type="button"
          class="gallery__action gallery__action--export"
          onClick={() => onExport?.()}
        >
          Export
        </button>
        <button
          type="button"
          class="gallery__action gallery__action--import"
          onClick={() => onImport?.()}
        >
          Import
        </button>
      </section>

      {showNewBeltDialog.value && (
        <div class="gallery__dialog-backdrop" role="presentation">
          <div role="dialog" aria-label="New Belt" class="gallery__dialog">
            <h3>New Belt</h3>
            <div class="gallery__field">
              <label id="new-belt-height-label">Belt height (mm)</label>
              <div
                class="gallery__chip-row"
                role="radiogroup"
                aria-labelledby="new-belt-height-label"
              >
                {[
                  { value: 38, label: '38mm (1.5" duty)' },
                  { value: 52, label: '52mm (2" duty)' },
                ].map((preset) => {
                  const selected = newBeltWidth.value === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      class={`gallery__chip${selected ? ' gallery__chip--selected' : ''}`}
                      onClick={() => { newBeltWidth.value = preset.value; }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <label
                htmlFor="new-belt-width-custom"
                class="gallery__field-sub"
              >
                Or custom
              </label>
              <input
                id="new-belt-width-custom"
                type="number"
                min="1"
                step="0.1"
                value={String(newBeltWidth.value)}
                aria-label="Custom belt height in millimeters"
                onInput={(e) => {
                  const n = Number((e.target as HTMLInputElement).value);
                  if (Number.isFinite(n) && n > 0) newBeltWidth.value = n;
                }}
              />
              {newBeltWidth.value !== 38 && newBeltWidth.value !== 52 && (
                <p class="gallery__field-hint" role="note">
                  Bundled mounts only exist for 38mm and 52mm. Custom-height belts
                  will show no compatible modules until you author a matching mount.
                </p>
              )}
            </div>
            <div class="gallery__dialog-actions">
              <button
                type="button"
                onClick={handleNewBelt}
                disabled={!(newBeltWidth.value > 0)}
              >
                Create
              </button>
              <button type="button" onClick={() => { showNewBeltDialog.value = false; }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {showNewModuleDialog.value && (
        <div class="gallery__dialog-backdrop" role="presentation">
          <div role="dialog" aria-label="New Module" class="gallery__dialog gallery__dialog--wide">
            <h3>New Module</h3>
            <p class="gallery__dialog-hint">
              A module is a plate plus one or more attachments. Pick both to
              get started — you can add more attachments in the module editor.
            </p>
            <div class="gallery__field">
              <label id="new-module-plate-label">Plate</label>
              <div
                class="gallery__chip-row"
                role="radiogroup"
                aria-labelledby="new-module-plate-label"
              >
                {supportedPlates.map((p) => {
                  const selected = newModulePlateSlug.value === p.slug;
                  return (
                    <button
                      key={p.slug}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      class={`gallery__chip${selected ? ' gallery__chip--selected' : ''}`}
                      onClick={() => { newModulePlateSlug.value = p.slug; }}
                    >
                      {p.grid} · {p.beltWidth}mm × {p.thickness}mm
                    </button>
                  );
                })}
              </div>
            </div>
            <div class="gallery__field">
              <label htmlFor="new-module-attachment-search">Initial attachment</label>
              <input
                id="new-module-attachment-search"
                type="search"
                placeholder="Search attachments…"
                value={newModuleSearch.value}
                onInput={(e) => { newModuleSearch.value = (e.target as HTMLInputElement).value; }}
              />
              <div class="gallery__attachment-grid" role="listbox" aria-label="Attachment options">
                {(() => {
                  const q = newModuleSearch.value.toLowerCase().trim();
                  const filtered = attachments.filter((a) => {
                    if (a.slug === 'kanix-plate') return false;
                    if (a.noModel) return false;
                    if (!q) return true;
                    return a.name.toLowerCase().includes(q);
                  });
                  if (filtered.length === 0) {
                    return (
                      <p class="gallery__attachment-empty">
                        No attachments match "{newModuleSearch.value}".
                      </p>
                    );
                  }
                  return filtered.flatMap((a) => {
                    const items: JSX.Element[] = [];
                    if (a.variants && a.variants.length > 0) {
                      for (const v of a.variants) {
                        const selected =
                          newModuleAttachmentSlug.value === a.slug &&
                          newModuleAttachmentVariantId.value === v.id;
                        items.push(
                          <button
                            key={`${a.slug}/${v.id}`}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            class={`gallery__attachment-card${selected ? ' gallery__attachment-card--selected' : ''}`}
                            onClick={() => {
                              newModuleAttachmentSlug.value = a.slug;
                              newModuleAttachmentVariantId.value = v.id;
                            }}
                          >
                            <span class="gallery__attachment-name">{a.name}</span>
                            <span class="gallery__attachment-variant">{v.label}</span>
                          </button>,
                        );
                      }
                    } else {
                      const selected = newModuleAttachmentSlug.value === a.slug;
                      items.push(
                        <button
                          key={a.slug}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          class={`gallery__attachment-card${selected ? ' gallery__attachment-card--selected' : ''}`}
                          onClick={() => {
                            newModuleAttachmentSlug.value = a.slug;
                            newModuleAttachmentVariantId.value = undefined;
                          }}
                        >
                          <span class="gallery__attachment-name">{a.name}</span>
                        </button>,
                      );
                    }
                    return items;
                  });
                })()}
              </div>
            </div>
            <div class="gallery__field">
              <label htmlFor="new-module-name">Module name</label>
              <input
                id="new-module-name"
                type="text"
                placeholder={autoName()}
                value={newModuleName.value}
                onInput={(e) => { newModuleName.value = (e.target as HTMLInputElement).value; }}
              />
            </div>
            <div class="gallery__dialog-actions">
              <button
                type="button"
                onClick={handleNewModule}
                disabled={!newModuleAttachmentSlug.value}
              >
                Create
              </button>
              <button type="button" onClick={() => { showNewModuleDialog.value = false; }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteBelt.value !== null && (
        <div class="gallery__dialog-backdrop" role="presentation">
          <div role="alertdialog" aria-label="Confirm Delete Belt" class="gallery__dialog">
            <h3>Delete Belt</h3>
            <p>Are you sure you want to delete this belt? This cannot be undone.</p>
            <div class="gallery__dialog-actions">
              <button type="button" onClick={() => handleDeleteBelt(confirmDeleteBelt.value!)}>Delete</button>
              <button type="button" onClick={() => { confirmDeleteBelt.value = null; }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteModule.value !== null && (
        <div class="gallery__dialog-backdrop" role="presentation">
          <div role="alertdialog" aria-label="Confirm Delete Module" class="gallery__dialog">
            <h3>Delete Module</h3>
            <p>Are you sure you want to delete this module? This cannot be undone.</p>
            <div class="gallery__dialog-actions">
              <button type="button" onClick={() => handleDeleteModule(confirmDeleteModule.value!)}>Delete</button>
              <button type="button" onClick={() => { confirmDeleteModule.value = null; }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {confirmResetPreset.value !== null && (
        <div class="gallery__dialog-backdrop" role="presentation">
          <div role="alertdialog" aria-label="Confirm Reset to Original" class="gallery__dialog">
            <h3>Reset to Original</h3>
            <p>This will discard your changes and restore the bundled default. This cannot be undone.</p>
            <div class="gallery__dialog-actions">
              <button type="button" onClick={() => handleResetPreset(confirmResetPreset.value!)}>Reset</button>
              <button type="button" onClick={() => { confirmResetPreset.value = null; }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
