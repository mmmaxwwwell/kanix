import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { signal } from '@preact/signals';
import type { Belt, Module, Plate, BeltClip } from '../../src/lib/editor/types';

// Mock plates and belt-clips data modules (they use loadHoles which reads filesystem)
const MOCK_PLATE_3x2: Plate = {
  kind: 'plate',
  slug: 'plate-3x2-38x5.3',
  name: 'Kanix Plate 3x2 (38mm, 5.3mm)',
  grid: '3x2',
  thickness: 5.3,
  beltWidth: 38,
  scadFile: 'scad/plates/kanix_plate_3x2_38x5.3.scad',
  stlFile: 'plates/kanix_plate_3x2_38x5.3.stl',
  holes: [
    { name: 'bolt_1_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
    { name: 'bolt_2_1', x: 10, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
  ],
  beltMountHoles: [],
};

const MOCK_PLATE_4x2: Plate = {
  ...MOCK_PLATE_3x2,
  slug: 'plate-4x2-38x5.3',
  name: 'Kanix Plate 4x2 (38mm, 5.3mm)',
  grid: '4x2',
};

const MOCK_PLATE_3x3_65: Plate = {
  kind: 'plate',
  slug: 'plate-3x3-52x6.5',
  name: 'Kanix Plate 3x3 (52mm, 6.5mm)',
  grid: '3x3',
  thickness: 6.5,
  beltWidth: 52,
  scadFile: 'scad/plates/kanix_plate_3x3_52x6.5.scad',
  stlFile: 'plates/kanix_plate_3x3_52x6.5.stl',
  holes: [
    { name: 'bolt_1_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
  ],
  beltMountHoles: [],
};

const MOCK_PLATE_3x3_12: Plate = {
  ...MOCK_PLATE_3x3_65,
  slug: 'plate-3x3-52x12',
  name: 'Kanix Plate 3x3 (52mm, 12mm)',
  thickness: 12,
};

const MOCK_PLATE_4x3_65: Plate = {
  ...MOCK_PLATE_3x3_65,
  slug: 'plate-4x3-52x6.5',
  name: 'Kanix Plate 4x3 (52mm, 6.5mm)',
  grid: '4x3',
};

const MOCK_PLATE_4x3_12: Plate = {
  ...MOCK_PLATE_4x3_65,
  slug: 'plate-4x3-52x12',
  name: 'Kanix Plate 4x3 (52mm, 12mm)',
  thickness: 12,
};

const MOCK_CLIP_3x2: BeltClip = {
  kind: 'belt-clip',
  slug: 'belt-clip-3x2-38',
  name: 'Kanix Belt Clip 3x2 (38mm)',
  grid: '3x2',
  beltWidth: 38,
  scadFile: 'scad/belt_clip_3x2_38mm.scad',
  stlFile: 'belt_clip_3x2_38mm.stl',
  holes: [
    { name: 'bolt_1_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
  ],
  beltMountHoles: [],
};

const MOCK_CLIP_4x2: BeltClip = {
  ...MOCK_CLIP_3x2,
  slug: 'belt-clip-4x2-38',
  name: 'Kanix Belt Clip 4x2 (38mm)',
  grid: '4x2',
};

const MOCK_CLIP_3x3: BeltClip = {
  kind: 'belt-clip',
  slug: 'belt-clip-3x3-52',
  name: 'Kanix Belt Clip 3x3 (52mm)',
  grid: '3x3',
  beltWidth: 52,
  scadFile: 'scad/belt_clip_3x3_52mm.scad',
  stlFile: 'belt_clip_3x3_52mm.stl',
  holes: [
    { name: 'bolt_1_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
  ],
  beltMountHoles: [],
};

const MOCK_CLIP_4x3: BeltClip = {
  ...MOCK_CLIP_3x3,
  slug: 'belt-clip-4x3-52',
  name: 'Kanix Belt Clip 4x3 (52mm)',
  grid: '4x3',
};

import Gallery from '../../src/components/editor/Gallery';

const MOCK_PLATES = [
  MOCK_PLATE_3x2,
  MOCK_PLATE_4x2,
  MOCK_PLATE_3x3_65,
  MOCK_PLATE_3x3_12,
  MOCK_PLATE_4x3_65,
  MOCK_PLATE_4x3_12,
];

const MOCK_BELT_CLIPS = [
  MOCK_CLIP_3x2,
  MOCK_CLIP_4x2,
  MOCK_CLIP_3x3,
  MOCK_CLIP_4x3,
];

// -- Test fixtures --

const SYSTEM_BELT: Belt = {
  slug: 'walker',
  name: 'Walker Belt',
  width: 38,
  slots: [{ kind: 'single', moduleId: 'mod-walker-0', angleDeg: 90 }],
};

const USER_BELT: Belt = {
  slug: 'my-custom-belt',
  name: 'My Custom Belt',
  width: 52,
  slots: [],
};

const SYSTEM_MODULE: Module = {
  id: 'mod-walker-0',
  name: 'Carabiner Module',
  mount: MOCK_PLATE_3x2,
  attachments: [
    { attachmentSlug: 'carabiner-clip', originCell: { row: 0, col: 0 }, rotation: 0 },
  ],
};

const USER_MODULE: Module = {
  id: 'user-mod-1',
  name: 'My Module',
  mount: MOCK_PLATE_3x3_65,
  attachments: [],
};

const UNVALIDATED_MODULE: Module = {
  id: 'user-mod-unvalidated',
  name: 'Unvalidated Module',
  mount: MOCK_PLATE_3x2,
  attachments: [
    { attachmentSlug: 'carabiner-clip', originCell: { row: 0, col: 0 }, rotation: 0 },
  ],
  validatedCollisions: false,
};

// -- Helpers --

let container: HTMLDivElement;

function setup() {
  container = document.createElement('div');
  document.body.appendChild(container);
}

function teardown() {
  act(() => {
    render(null, container);
  });
  container.remove();
}

function renderGallery(overrides?: Partial<{
  belts: Belt[];
  modules: Module[];
  isSystemBelt: (slug: string) => boolean;
  isSystemModule: (id: string) => boolean;
  onOpenBelt: (slug: string) => void;
  onOpenModule: (id: string) => void;
  onNewBelt: (belt: Belt) => void;
  onNewModule: (module: Module) => void;
  onSaveModule: (module: Module) => void;
  onSaveBelt: (belt: Belt) => void;
  onDeleteModule: (moduleId: string) => boolean;
  onDeleteBelt: (slug: string) => boolean;
  onCopySystemModule: (moduleId: string) => Module | null;
  onValidateModule: (moduleId: string) => Promise<boolean>;
  activeBeltWidth: 38 | 52 | null;
}>) {
  const belts = overrides?.belts ?? [SYSTEM_BELT, USER_BELT];
  const modules = overrides?.modules ?? [SYSTEM_MODULE, USER_MODULE];

  const props = {
    plates: MOCK_PLATES,
    beltClips: MOCK_BELT_CLIPS,
    allBelts: signal(belts) as any,
    allModules: signal(modules) as any,
    isSystemBelt: overrides?.isSystemBelt ?? ((slug: string) => slug === 'walker'),
    isSystemModule: overrides?.isSystemModule ?? ((id: string) => id === 'mod-walker-0'),
    onOpenBelt: overrides?.onOpenBelt ?? vi.fn(),
    onOpenModule: overrides?.onOpenModule ?? vi.fn(),
    onNewBelt: overrides?.onNewBelt ?? vi.fn(),
    onNewModule: overrides?.onNewModule ?? vi.fn(),
    onSaveModule: overrides?.onSaveModule,
    onSaveBelt: overrides?.onSaveBelt,
    onDeleteModule: overrides?.onDeleteModule,
    onDeleteBelt: overrides?.onDeleteBelt,
    onCopySystemModule: overrides?.onCopySystemModule,
    onValidateModule: overrides?.onValidateModule,
    activeBeltWidth: overrides?.activeBeltWidth ?? null,
  };
  act(() => {
    render(<Gallery {...props} />, container);
  });
  return props;
}

// -- Tests --

beforeEach(setup);
afterEach(teardown);

describe('Gallery', () => {
  describe('FR-330 — listing belts, modules, and presets', () => {
    it('lists all belts with their names', () => {
      renderGallery();
      const beltCards = container.querySelectorAll('.gallery__belts .gallery__card');
      expect(beltCards).toHaveLength(2);

      const names = Array.from(beltCards).map((c) =>
        c.querySelector('.gallery__card-name')?.textContent,
      );
      expect(names).toContain('Walker Belt');
      expect(names).toContain('My Custom Belt');
    });

    it('lists all modules with their names', () => {
      renderGallery();
      const moduleCards = container.querySelectorAll('.gallery__modules .gallery__card');
      expect(moduleCards).toHaveLength(2);

      const names = Array.from(moduleCards).map((c) =>
        c.querySelector('.gallery__card-name')?.textContent,
      );
      expect(names).toContain('Carabiner Module');
      expect(names).toContain('My Module');
    });

    it('distinguishes system presets with a badge', () => {
      renderGallery();
      const systemBeltCard = Array.from(
        container.querySelectorAll('.gallery__belts .gallery__card'),
      ).find((c) => c.getAttribute('data-system') === 'true');

      expect(systemBeltCard).toBeTruthy();
      expect(systemBeltCard!.querySelector('.gallery__badge')?.textContent).toBe('Preset');
    });

    it('does not show badge on user-saved entries', () => {
      renderGallery();
      const userBeltCard = Array.from(
        container.querySelectorAll('.gallery__belts .gallery__card'),
      ).find((c) => !c.getAttribute('data-system'));

      expect(userBeltCard).toBeTruthy();
      expect(userBeltCard!.querySelector('.gallery__badge')).toBeFalsy();
    });

    it('renders with empty lists', () => {
      renderGallery({ belts: [], modules: [] });
      const beltCards = container.querySelectorAll('.gallery__belts .gallery__card');
      const moduleCards = container.querySelectorAll('.gallery__modules .gallery__card');
      expect(beltCards).toHaveLength(0);
      expect(moduleCards).toHaveLength(0);
    });

    it('calls onOpenBelt when a belt card is clicked', () => {
      const onOpenBelt = vi.fn();
      renderGallery({ onOpenBelt });

      const beltCards = container.querySelectorAll('.gallery__belts .gallery__card');
      act(() => {
        (beltCards[0] as HTMLElement).click();
      });

      expect(onOpenBelt).toHaveBeenCalledWith('walker');
    });

    it('calls onOpenModule when a module card is clicked', () => {
      const onOpenModule = vi.fn();
      renderGallery({ onOpenModule });

      const moduleCards = container.querySelectorAll('.gallery__modules .gallery__card');
      act(() => {
        (moduleCards[1] as HTMLElement).click();
      });

      expect(onOpenModule).toHaveBeenCalledWith('user-mod-1');
    });
  });

  describe('FR-331 — New Belt dialog', () => {
    it('opens the New Belt dialog when button is clicked', () => {
      renderGallery();
      expect(container.querySelector('[aria-label="New Belt"]')).toBeFalsy();

      const newBeltBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Belt',
      ) as HTMLElement;
      expect(newBeltBtn).toBeTruthy();

      act(() => {
        newBeltBtn.click();
      });

      const dialog = container.querySelector('[role="dialog"][aria-label="New Belt"]');
      expect(dialog).toBeTruthy();
    });

    it('creates a belt with width 38 by default', () => {
      const onNewBelt = vi.fn();
      renderGallery({ onNewBelt });

      // Open dialog
      const newBeltBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Belt',
      ) as HTMLElement;
      act(() => { newBeltBtn.click(); });

      // Click Create
      const createBtn = container.querySelector('[role="dialog"][aria-label="New Belt"] button');
      act(() => { (createBtn as HTMLElement).click(); });

      expect(onNewBelt).toHaveBeenCalledTimes(1);
      const belt = onNewBelt.mock.calls[0][0];
      expect(belt.width).toBe(38);
      expect(belt.slots).toEqual([]);
      expect(belt.name).toBe('New Belt');
      expect(belt.slug).toMatch(/^belt-/);
    });

    it('creates a belt with width 52 when selected', () => {
      const onNewBelt = vi.fn();
      renderGallery({ onNewBelt });

      const newBeltBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Belt',
      ) as HTMLElement;
      act(() => { newBeltBtn.click(); });

      const select = container.querySelector('#new-belt-width') as HTMLSelectElement;
      act(() => {
        select.value = '52';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });

      const createBtn = container.querySelector('[role="dialog"][aria-label="New Belt"] button');
      act(() => { (createBtn as HTMLElement).click(); });

      expect(onNewBelt).toHaveBeenCalledTimes(1);
      expect(onNewBelt.mock.calls[0][0].width).toBe(52);
    });

    it('closes the dialog on Cancel', () => {
      renderGallery();

      const newBeltBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Belt',
      ) as HTMLElement;
      act(() => { newBeltBtn.click(); });

      expect(container.querySelector('[role="dialog"]')).toBeTruthy();

      const cancelBtn = Array.from(
        container.querySelectorAll('[role="dialog"][aria-label="New Belt"] button'),
      ).find((b) => b.textContent === 'Cancel') as HTMLElement;
      act(() => { cancelBtn.click(); });

      expect(container.querySelector('[role="dialog"]')).toBeFalsy();
    });
  });

  describe('FR-332 — New Module dialog', () => {
    it('opens the New Module dialog when button is clicked', () => {
      renderGallery();

      const newModuleBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Module',
      ) as HTMLElement;
      expect(newModuleBtn).toBeTruthy();

      act(() => { newModuleBtn.click(); });

      const dialog = container.querySelector('[role="dialog"][aria-label="New Module"]');
      expect(dialog).toBeTruthy();
    });

    it('has mount type, grid, and thickness pickers', () => {
      renderGallery();

      const newModuleBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Module',
      ) as HTMLElement;
      act(() => { newModuleBtn.click(); });

      expect(container.querySelector('#new-module-mount-kind')).toBeTruthy();
      expect(container.querySelector('#new-module-grid')).toBeTruthy();
      // Thickness shown for plate
      expect(container.querySelector('#new-module-thickness')).toBeTruthy();
    });

    it('creates a module with plate mount when submitted', () => {
      const onNewModule = vi.fn();
      renderGallery({ onNewModule });

      const newModuleBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Module',
      ) as HTMLElement;
      act(() => { newModuleBtn.click(); });

      // Default: plate, 3x2, 5.3mm
      const createBtn = Array.from(
        container.querySelectorAll('[role="dialog"][aria-label="New Module"] button'),
      ).find((b) => b.textContent === 'Create') as HTMLElement;
      act(() => { createBtn.click(); });

      expect(onNewModule).toHaveBeenCalledTimes(1);
      const mod = onNewModule.mock.calls[0][0];
      expect(mod.mount.kind).toBe('plate');
      expect(mod.mount.grid).toBe('3x2');
      expect(mod.mount.thickness).toBe(5.3);
      expect(mod.attachments).toEqual([]);
      expect(mod.name).toBe('New Module');
    });

    it('creates a module with belt-clip mount when selected', () => {
      const onNewModule = vi.fn();
      renderGallery({ onNewModule });

      const newModuleBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Module',
      ) as HTMLElement;
      act(() => { newModuleBtn.click(); });

      // Change to belt-clip
      const kindSelect = container.querySelector('#new-module-mount-kind') as HTMLSelectElement;
      act(() => {
        kindSelect.value = 'belt-clip';
        kindSelect.dispatchEvent(new Event('change', { bubbles: true }));
      });

      const createBtn = Array.from(
        container.querySelectorAll('[role="dialog"][aria-label="New Module"] button'),
      ).find((b) => b.textContent === 'Create') as HTMLElement;
      act(() => { createBtn.click(); });

      expect(onNewModule).toHaveBeenCalledTimes(1);
      const mod = onNewModule.mock.calls[0][0];
      expect(mod.mount.kind).toBe('belt-clip');
      expect(mod.mount.grid).toBe('3x2');
    });

    it('hides thickness picker for belt-clip mount', () => {
      renderGallery();

      const newModuleBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Module',
      ) as HTMLElement;
      act(() => { newModuleBtn.click(); });

      // Initially visible for plate
      expect(container.querySelector('#new-module-thickness')).toBeTruthy();

      // Switch to belt-clip
      const kindSelect = container.querySelector('#new-module-mount-kind') as HTMLSelectElement;
      act(() => {
        kindSelect.value = 'belt-clip';
        kindSelect.dispatchEvent(new Event('change', { bubbles: true }));
      });

      expect(container.querySelector('#new-module-thickness')).toBeFalsy();
    });

    it('compatibility-filters grids when activeBeltWidth is 38 (FR-150)', () => {
      renderGallery({ activeBeltWidth: 38 });

      const newModuleBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Module',
      ) as HTMLElement;
      act(() => { newModuleBtn.click(); });

      const gridSelect = container.querySelector('#new-module-grid') as HTMLSelectElement;
      const options = Array.from(gridSelect.querySelectorAll('option')).map((o) => o.value);
      expect(options).toEqual(['3x2', '4x2']);
      expect(options).not.toContain('3x3');
      expect(options).not.toContain('4x3');
    });

    it('compatibility-filters grids when activeBeltWidth is 52 (FR-151)', () => {
      renderGallery({ activeBeltWidth: 52 });

      const newModuleBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Module',
      ) as HTMLElement;
      act(() => { newModuleBtn.click(); });

      const gridSelect = container.querySelector('#new-module-grid') as HTMLSelectElement;
      const options = Array.from(gridSelect.querySelectorAll('option')).map((o) => o.value);
      expect(options).toEqual(['3x3', '4x3']);
      expect(options).not.toContain('3x2');
      expect(options).not.toContain('4x2');
    });

    it('shows all grids when no active belt width', () => {
      renderGallery({ activeBeltWidth: null });

      const newModuleBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Module',
      ) as HTMLElement;
      act(() => { newModuleBtn.click(); });

      const gridSelect = container.querySelector('#new-module-grid') as HTMLSelectElement;
      const options = Array.from(gridSelect.querySelectorAll('option')).map((o) => o.value);
      expect(options).toEqual(['3x2', '4x2', '3x3', '4x3']);
    });

    it('thickness options change based on grid per FR-152', () => {
      renderGallery();

      const newModuleBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Module',
      ) as HTMLElement;
      act(() => { newModuleBtn.click(); });

      // Default grid 3x2 → 38mm → thickness 5.3 only
      let thicknessSelect = container.querySelector('#new-module-thickness') as HTMLSelectElement;
      let options = Array.from(thicknessSelect.querySelectorAll('option')).map((o) => o.value);
      expect(options).toEqual(['5.3']);

      // Switch to 3x3 grid → 52mm → thicknesses 6.5 and 12
      const gridSelect = container.querySelector('#new-module-grid') as HTMLSelectElement;
      act(() => {
        gridSelect.value = '3x3';
        gridSelect.dispatchEvent(new Event('change', { bubbles: true }));
      });

      thicknessSelect = container.querySelector('#new-module-thickness') as HTMLSelectElement;
      options = Array.from(thicknessSelect.querySelectorAll('option')).map((o) => o.value);
      expect(options).toEqual(['6.5', '12']);
    });

    it('closes dialog on Cancel', () => {
      renderGallery();

      const newModuleBtn = Array.from(container.querySelectorAll('.gallery__action')).find(
        (b) => b.textContent === 'New Module',
      ) as HTMLElement;
      act(() => { newModuleBtn.click(); });

      expect(container.querySelector('[role="dialog"]')).toBeTruthy();

      const cancelBtn = Array.from(
        container.querySelectorAll('[role="dialog"][aria-label="New Module"] button'),
      ).find((b) => b.textContent === 'Cancel') as HTMLElement;
      act(() => { cancelBtn.click(); });

      expect(container.querySelector('[role="dialog"]')).toBeFalsy();
    });
  });

  describe('FR-335 — Delete actions', () => {
    it('shows Delete button for user-saved belts but not system belts', () => {
      renderGallery();
      const beltItems = container.querySelectorAll('.gallery__belts .gallery__item');

      // System belt (walker) should NOT have delete button
      const systemItem = Array.from(beltItems).find((li) =>
        li.querySelector('[data-system="true"]'),
      );
      expect(systemItem?.querySelector('.gallery__delete')).toBeFalsy();

      // User belt should have delete button
      const userItem = Array.from(beltItems).find((li) =>
        !li.querySelector('[data-system="true"]'),
      );
      expect(userItem?.querySelector('.gallery__delete')).toBeTruthy();
    });

    it('shows Delete button for user-saved modules but not system modules', () => {
      renderGallery();
      const moduleItems = container.querySelectorAll('.gallery__modules .gallery__item');

      const systemItem = Array.from(moduleItems).find((li) =>
        li.querySelector('[data-system="true"]'),
      );
      expect(systemItem?.querySelector('.gallery__delete')).toBeFalsy();

      const userItem = Array.from(moduleItems).find((li) =>
        !li.querySelector('[data-system="true"]'),
      );
      expect(userItem?.querySelector('.gallery__delete')).toBeTruthy();
    });

    it('opens confirmation dialog and calls onDeleteBelt on confirm', () => {
      const onDeleteBelt = vi.fn().mockReturnValue(true);
      renderGallery({ onDeleteBelt });

      // Click the Delete button on user belt
      const userBeltItem = Array.from(
        container.querySelectorAll('.gallery__belts .gallery__item'),
      ).find((li) => !li.querySelector('[data-system="true"]'));
      const deleteBtn = userBeltItem?.querySelector('.gallery__delete') as HTMLElement;
      act(() => { deleteBtn.click(); });

      // Confirmation dialog should appear
      const dialog = container.querySelector('[role="alertdialog"][aria-label="Confirm Delete Belt"]');
      expect(dialog).toBeTruthy();

      // Click Delete in the confirmation dialog
      const confirmBtn = Array.from(dialog!.querySelectorAll('button')).find(
        (b) => b.textContent === 'Delete',
      ) as HTMLElement;
      act(() => { confirmBtn.click(); });

      expect(onDeleteBelt).toHaveBeenCalledWith('my-custom-belt');
      // Dialog should close
      expect(container.querySelector('[role="alertdialog"]')).toBeFalsy();
    });

    it('cancels delete confirmation without calling onDeleteBelt', () => {
      const onDeleteBelt = vi.fn();
      renderGallery({ onDeleteBelt });

      const userBeltItem = Array.from(
        container.querySelectorAll('.gallery__belts .gallery__item'),
      ).find((li) => !li.querySelector('[data-system="true"]'));
      const deleteBtn = userBeltItem?.querySelector('.gallery__delete') as HTMLElement;
      act(() => { deleteBtn.click(); });

      const dialog = container.querySelector('[role="alertdialog"][aria-label="Confirm Delete Belt"]');
      const cancelBtn = Array.from(dialog!.querySelectorAll('button')).find(
        (b) => b.textContent === 'Cancel',
      ) as HTMLElement;
      act(() => { cancelBtn.click(); });

      expect(onDeleteBelt).not.toHaveBeenCalled();
      expect(container.querySelector('[role="alertdialog"]')).toBeFalsy();
    });

    it('opens confirmation dialog and calls onDeleteModule on confirm', () => {
      const onDeleteModule = vi.fn().mockReturnValue(true);
      renderGallery({ onDeleteModule });

      const userModuleItem = Array.from(
        container.querySelectorAll('.gallery__modules .gallery__item'),
      ).find((li) => !li.querySelector('[data-system="true"]'));
      const deleteBtn = userModuleItem?.querySelector('.gallery__delete') as HTMLElement;
      act(() => { deleteBtn.click(); });

      const dialog = container.querySelector('[role="alertdialog"][aria-label="Confirm Delete Module"]');
      expect(dialog).toBeTruthy();

      const confirmBtn = Array.from(dialog!.querySelectorAll('button')).find(
        (b) => b.textContent === 'Delete',
      ) as HTMLElement;
      act(() => { confirmBtn.click(); });

      expect(onDeleteModule).toHaveBeenCalledWith('user-mod-1');
      expect(container.querySelector('[role="alertdialog"]')).toBeFalsy();
    });
  });

  describe('FR-283 — Validate now action on gallery entries', () => {
    it('marks modules with validatedCollisions: false with an Unvalidated badge', () => {
      renderGallery({ modules: [USER_MODULE, UNVALIDATED_MODULE] });

      const moduleCards = container.querySelectorAll('.gallery__modules .gallery__card');
      const unvalidatedCard = Array.from(moduleCards).find(
        (c) => c.getAttribute('data-unvalidated') === 'true',
      );
      expect(unvalidatedCard).toBeTruthy();
      expect(unvalidatedCard!.querySelector('.gallery__badge--warning')?.textContent).toBe('Unvalidated');
    });

    it('does not show Unvalidated badge on validated modules', () => {
      renderGallery({ modules: [USER_MODULE] });

      const moduleCards = container.querySelectorAll('.gallery__modules .gallery__card');
      const unvalidatedCards = Array.from(moduleCards).filter(
        (c) => c.getAttribute('data-unvalidated') === 'true',
      );
      expect(unvalidatedCards).toHaveLength(0);
    });

    it('shows "Validate now" button on unvalidated modules when onValidateModule is provided', () => {
      const onValidateModule = vi.fn().mockResolvedValue(true);
      renderGallery({
        modules: [USER_MODULE, UNVALIDATED_MODULE],
        onValidateModule,
      });

      const validateBtn = container.querySelector('.gallery__validate') as HTMLElement;
      expect(validateBtn).toBeTruthy();
      expect(validateBtn.textContent).toBe('Validate now');
      expect(validateBtn.getAttribute('aria-label')).toBe('Validate Unvalidated Module');
    });

    it('does not show "Validate now" button when onValidateModule is not provided', () => {
      renderGallery({ modules: [USER_MODULE, UNVALIDATED_MODULE] });

      const validateBtn = container.querySelector('.gallery__validate');
      expect(validateBtn).toBeFalsy();
    });

    it('calls onValidateModule when "Validate now" is clicked', async () => {
      let resolveValidation!: (value: boolean) => void;
      const onValidateModule = vi.fn().mockImplementation(
        () => new Promise<boolean>((r) => { resolveValidation = r; }),
      );
      renderGallery({
        modules: [USER_MODULE, UNVALIDATED_MODULE],
        onValidateModule,
      });

      const validateBtn = container.querySelector('.gallery__validate') as HTMLElement;
      act(() => { validateBtn.click(); });

      expect(onValidateModule).toHaveBeenCalledWith('user-mod-unvalidated');

      // Button shows "Validating…" while in progress
      expect(container.querySelector('.gallery__validate')?.textContent).toBe('Validating…');

      // Resolve the validation
      await act(async () => { resolveValidation(true); });

      // Button text reverts after completion
      const btn = container.querySelector('.gallery__validate');
      if (btn) {
        expect(btn.textContent).toBe('Validate now');
      }
    });
  });

  describe('FR-336 — Edit-in-place with copy-on-edit for presets', () => {
    it('opens user module directly via onOpenModule', () => {
      const onOpenModule = vi.fn();
      renderGallery({ onOpenModule });

      const userModuleCard = Array.from(
        container.querySelectorAll('.gallery__modules .gallery__card'),
      ).find((c) => !c.getAttribute('data-system')) as HTMLElement;
      act(() => { userModuleCard.click(); });

      expect(onOpenModule).toHaveBeenCalledWith('user-mod-1');
    });

    it('creates a copy when opening a system module for editing', () => {
      const onOpenModule = vi.fn();
      const copiedModule: Module = {
        id: 'copy-123',
        name: 'Carabiner Module (copy)',
        mount: MOCK_PLATE_3x2,
        attachments: [],
      };
      const onCopySystemModule = vi.fn().mockReturnValue(copiedModule);
      renderGallery({ onOpenModule, onCopySystemModule });

      const systemModuleCard = Array.from(
        container.querySelectorAll('.gallery__modules .gallery__card'),
      ).find((c) => c.getAttribute('data-system') === 'true') as HTMLElement;
      act(() => { systemModuleCard.click(); });

      expect(onCopySystemModule).toHaveBeenCalledWith('mod-walker-0');
      expect(onOpenModule).toHaveBeenCalledWith('copy-123');
    });

    it('falls back to direct open when onCopySystemModule is not provided', () => {
      const onOpenModule = vi.fn();
      renderGallery({ onOpenModule });

      const systemModuleCard = Array.from(
        container.querySelectorAll('.gallery__modules .gallery__card'),
      ).find((c) => c.getAttribute('data-system') === 'true') as HTMLElement;
      act(() => { systemModuleCard.click(); });

      expect(onOpenModule).toHaveBeenCalledWith('mod-walker-0');
    });
  });
});
