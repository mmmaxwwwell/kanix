import { useSignal } from '@preact/signals';
import type { ReadonlySignal } from '@preact/signals';
import type { Belt, Module, Mount, Plate, BeltClip } from '../../lib/editor/types';

export interface GalleryProps {
  /** Plate registry (resolved server-side; node:fs cannot run in client bundles). */
  plates: Plate[];
  /** Belt-clip registry (resolved server-side; node:fs cannot run in client bundles). */
  beltClips: BeltClip[];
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
  /** Currently active belt width (for compatibility filtering in New Module dialog). */
  activeBeltWidth?: 38 | 52 | null;
  /** Called when user clicks "Export". */
  onExport?: () => void;
  /** Called when user clicks "Import". */
  onImport?: () => void;
}

type MountKind = 'plate' | 'belt-clip';
type Grid = '3x2' | '4x2' | '3x3' | '4x3';

/** Grids compatible with a given belt width per FR-150, FR-151. */
function compatibleGrids(beltWidth: 38 | 52 | null | undefined): Grid[] {
  if (beltWidth === 38) return ['3x2', '4x2'];
  if (beltWidth === 52) return ['3x3', '4x3'];
  return ['3x2', '4x2', '3x3', '4x3'];
}

/** Available thicknesses for a plate given belt width per FR-152. */
function compatibleThicknesses(beltWidth: 38 | 52): Array<5.3 | 6.5 | 12> {
  if (beltWidth === 38) return [5.3];
  return [6.5, 12];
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
  const newBeltWidth = useSignal<38 | 52>(38);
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

  function handleNewModule() {
    let mount: Mount;
    if (newModuleMountKind.value === 'plate') {
      const plate = findPlate(newModuleGrid.value, newModuleThickness.value);
      if (!plate) return;
      mount = plate;
    } else {
      const clip = findBeltClip(newModuleGrid.value);
      if (!clip) return;
      mount = clip;
    }

    const module: Module = {
      id: generateId(),
      name: 'New Module',
      mount,
      attachments: [],
    };
    onNewModule?.(module);
    showNewModuleDialog.value = false;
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

  return (
    <div class="gallery">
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

      <section class="gallery__modules">
        <h2>Modules</h2>
        <ul class="gallery__list" role="list">
          {allModules.value.map((mod) => (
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
              <label htmlFor="new-belt-width">Belt width</label>
              <select
                id="new-belt-width"
                value={String(newBeltWidth.value)}
                onChange={(e) => {
                  newBeltWidth.value = Number((e.target as HTMLSelectElement).value) as 38 | 52;
                }}
              >
                <option value="38">38mm (1.5" duty)</option>
                <option value="52">52mm (2" duty)</option>
              </select>
            </div>
            <div class="gallery__dialog-actions">
              <button type="button" onClick={handleNewBelt}>Create</button>
              <button type="button" onClick={() => { showNewBeltDialog.value = false; }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {showNewModuleDialog.value && (
        <div class="gallery__dialog-backdrop" role="presentation">
          <div role="dialog" aria-label="New Module" class="gallery__dialog">
            <h3>New Module</h3>
            <div class="gallery__field">
              <label htmlFor="new-module-mount-kind">Mount type</label>
              <select
                id="new-module-mount-kind"
                value={newModuleMountKind.value}
                onChange={(e) => handleMountKindChange((e.target as HTMLSelectElement).value as MountKind)}
              >
                <option value="plate">Plate</option>
                <option value="belt-clip">Belt Clip</option>
              </select>
            </div>
            <div class="gallery__field">
              <label htmlFor="new-module-grid">Grid</label>
              <select
                id="new-module-grid"
                value={newModuleGrid.value}
                onChange={(e) => handleGridChange((e.target as HTMLSelectElement).value as Grid)}
              >
                {grids.map((g) => (
                  <option key={g} value={g}>{g} ({beltWidthForGrid(g)}mm belt)</option>
                ))}
              </select>
            </div>
            {newModuleMountKind.value === 'plate' && thicknesses.length > 0 && (
              <div class="gallery__field">
                <label htmlFor="new-module-thickness">Thickness</label>
                <select
                  id="new-module-thickness"
                  value={String(newModuleThickness.value)}
                  onChange={(e) => {
                    newModuleThickness.value = Number((e.target as HTMLSelectElement).value);
                  }}
                >
                  {thicknesses.map((t) => (
                    <option key={t} value={String(t)}>{t}mm</option>
                  ))}
                </select>
              </div>
            )}
            <div class="gallery__dialog-actions">
              <button type="button" onClick={handleNewModule}>Create</button>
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
