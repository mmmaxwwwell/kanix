import { useSignal } from '@preact/signals';
import type { ReadonlySignal } from '@preact/signals';
import type { Belt, Module, Mount, Plate, BeltClip } from '../../lib/editor/types';
import { plates } from '../../data/plates';
import { beltClips } from '../../data/belt-clips';

export interface GalleryProps {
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
  /** Currently active belt width (for compatibility filtering in New Module dialog). */
  activeBeltWidth?: 38 | 52 | null;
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

/** Find the matching plate from the registry. */
function findPlate(grid: Grid, thickness: number): Plate | undefined {
  return plates.find((p) => p.grid === grid && p.thickness === thickness);
}

/** Find the matching belt clip from the registry. */
function findBeltClip(grid: Grid): BeltClip | undefined {
  const bw = beltWidthForGrid(grid);
  return beltClips.find((c) => c.grid === grid && c.beltWidth === bw);
}

/** Generate a simple unique id. */
function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function Gallery({
  allBelts,
  allModules,
  isSystemBelt,
  isSystemModule,
  onOpenBelt,
  onOpenModule,
  onNewBelt,
  onNewModule,
  activeBeltWidth,
}: GalleryProps) {
  const showNewBeltDialog = useSignal(false);
  const showNewModuleDialog = useSignal(false);
  const newBeltWidth = useSignal<38 | 52>(38);
  const newModuleMountKind = useSignal<MountKind>('plate');
  const newModuleGrid = useSignal<Grid>('3x2');
  const newModuleThickness = useSignal<number>(5.3);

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
                onClick={() => onOpenModule?.(mod.id)}
              >
                <span class="gallery__card-name">{mod.name}</span>
                {isSystemModule(mod.id) && (
                  <span class="gallery__badge">Preset</span>
                )}
                <span class="gallery__card-meta">{mod.mount.kind === 'plate' ? 'Plate' : 'Belt Clip'} {mod.mount.grid}</span>
              </button>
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
    </div>
  );
}
