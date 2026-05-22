import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import type { Belt, Module, SingleSlot, GroupSlot, HoleSpec, Slot } from '../../src/lib/editor/types';
import type { Action } from '../../src/lib/editor/actions';

/**
 * dnd-kit hooks rely on DOM measurement (getBoundingClientRect) which
 * returns zeros in jsdom. We mock DndContext, useDroppable, useDraggable,
 * and useDndMonitor to:
 *   1. verify the component wires hooks correctly,
 *   2. capture the onDragEnd handler so we can invoke it with mock events,
 *   3. avoid real DndContext dependency in the test harness.
 */
let capturedMonitorHandlers: Record<string, Function> = {};
const registeredDroppables: Array<{ id: string; data: any }> = [];
const registeredDraggables: Array<{ id: string; data: any; disabled?: boolean }> = [];

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: any }) => children,
  useDroppable: ({ id, data }: { id: string; data: any }) => {
    registeredDroppables.push({ id, data });
    return {
      setNodeRef: () => {},
      isOver: false,
      active: null,
      over: null,
    };
  },
  useDraggable: ({ id, data, disabled }: { id: string; data: any; disabled?: boolean }) => {
    registeredDraggables.push({ id, data, disabled });
    return {
      attributes: { role: 'button', tabIndex: 0 },
      listeners: {},
      setNodeRef: () => {},
      isDragging: false,
      transform: null,
    };
  },
  useDndMonitor: (handlers: Record<string, Function>) => {
    capturedMonitorHandlers = handlers;
  },
}));

// Import after mock so the mock is in place
const { default: BeltEditor } = await import(
  '../../src/components/editor/BeltEditor'
);

// -- Test fixtures --

function makeHole(name: string, x: number, y: number): HoleSpec {
  return { name, x, y, z: 0, normal: [0, 0, 1], boltSize: 'M3' };
}

function makeModule(id: string, name: string, beltWidth: 38 | 52 = 52): Module {
  return {
    id,
    name,
    mount: {
      kind: 'plate',
      slug: `plate-3x2-${beltWidth}x12`,
      name: 'Test Plate',
      grid: '3x2',
      thickness: 12,
      beltWidth,
      scadFile: 'scad/plate.scad',
      stlFile: 'plate.stl',
      holes: [makeHole('bolt_1_1', 0, 0), makeHole('bolt_2_1', 10, 0)],
      beltMountHoles: [makeHole('belt_1', 5, -5)],
    },
    attachments: [],
  };
}

const MOD_A = makeModule('mod-a', 'Leash Holder');
const MOD_B = makeModule('mod-b', 'Treat Pouch');
const MOD_C = makeModule('mod-c', 'Clicker Mount');

function makeBelt(slots: SingleSlot[]): Belt {
  return {
    slug: 'test-belt',
    name: 'Test Belt',
    width: 52,
    slots,
  };
}

const THREE_SLOT_BELT = makeBelt([
  { kind: 'single', moduleId: 'mod-a', angleDeg: 0 },
  { kind: 'single', moduleId: 'mod-b', angleDeg: 90 },
  { kind: 'single', moduleId: 'mod-c', angleDeg: 270 },
]);

const MODULES = [MOD_A, MOD_B, MOD_C];

// -- Helpers --

let container: HTMLDivElement;

function setup() {
  container = document.createElement('div');
  document.body.appendChild(container);
  capturedMonitorHandlers = {};
  registeredDroppables.length = 0;
  registeredDraggables.length = 0;
}

function teardown() {
  act(() => {
    render(null, container);
  });
  container.remove();
}

function renderBeltEditor(overrides?: Partial<{
  belt: Belt;
  modules: Module[];
  dispatch: (a: Action) => void;
  attachmentRegistry: Map<string, { holes: HoleSpec[]; variants?: Array<{ id: string; holes: HoleSpec[] }> }>;
}>) {
  const props = {
    belt: overrides?.belt ?? THREE_SLOT_BELT,
    modules: overrides?.modules ?? MODULES,
    dispatch: overrides?.dispatch ?? vi.fn(),
    attachmentRegistry: overrides?.attachmentRegistry,
  };
  act(() => {
    render(<BeltEditor {...props} />, container);
  });
  return props;
}

/** Get the main button inside a .belt-slot wrapper. */
function getSlotButton(angle: number): HTMLElement | null {
  const wrapper = container.querySelector(`[data-angle="${angle}"]`);
  return wrapper?.querySelector('.belt-slot__main') as HTMLElement | null;
}

// -- Tests --

beforeEach(setup);
afterEach(teardown);

describe('BeltEditor', () => {
  describe('SVG belt canvas (FR-400)', () => {
    it('renders an SVG with the belt layout aria-label', () => {
      renderBeltEditor();
      const svg = container.querySelector('.belt-editor-svg');
      expect(svg).toBeTruthy();
      expect(svg!.getAttribute('aria-label')).toBe('Test Belt belt layout');
    });

    it('renders the PCB-trace style belt ellipse', () => {
      renderBeltEditor();
      const ellipses = container.querySelectorAll('.belt-editor-svg ellipse');
      expect(ellipses.length).toBeGreaterThanOrEqual(2);
      // Outer ellipse
      const outer = ellipses[0];
      expect(outer.getAttribute('stroke')).toBe('#f59e0b');
      expect(outer.getAttribute('stroke-width')).toBe('2.4');
    });

    it('renders the buckle rectangle at the top', () => {
      renderBeltEditor();
      const rect = container.querySelector('.belt-editor-svg rect');
      expect(rect).not.toBeNull();
      // Buckle is at the front (top) of the belt with dark fill and amber stroke
      expect(rect!.getAttribute('fill')).toBe('#1f2937');
      expect(rect!.getAttribute('stroke')).toBe('#f59e0b');
    });

    it('renders angle scale tick marks', () => {
      renderBeltEditor();
      const ticks = container.querySelectorAll('.belt-editor-svg line');
      // 12 ticks: 0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330
      expect(ticks).toHaveLength(12);
    });

    it('renders major tick labels at 0, 90, 180, 270', () => {
      renderBeltEditor();
      const labels = container.querySelectorAll('.belt-editor-svg text');
      const labelTexts = Array.from(labels).map((l) => l.textContent);
      expect(labelTexts).toContain('0°');
      expect(labelTexts).toContain('90°');
      expect(labelTexts).toContain('180°');
      expect(labelTexts).toContain('270°');
    });
  });

  describe('slot rendering with 3 slots at 0°, 90°, 270°', () => {
    it('renders 3 slot wrappers', () => {
      renderBeltEditor();
      const slots = container.querySelectorAll('.belt-slot');
      expect(slots).toHaveLength(3);
    });

    it('positions each slot at its angle', () => {
      renderBeltEditor();
      const slots = container.querySelectorAll('.belt-slot');
      const angles = Array.from(slots).map((b) =>
        Number(b.getAttribute('data-angle'))
      );
      expect(angles).toContain(0);
      expect(angles).toContain(90);
      expect(angles).toContain(270);
    });
  });

  describe('ARIA accessible names (FR-753)', () => {
    it('each slot main button has role="button"', () => {
      renderBeltEditor();
      const buttons = container.querySelectorAll('.belt-slot__main');
      for (const btn of buttons) {
        expect(btn.getAttribute('role')).toBe('button');
      }
    });

    it('slot at 0° has aria-label "Leash Holder at 0°"', () => {
      renderBeltEditor();
      const btn = getSlotButton(0);
      expect(btn).toBeTruthy();
      expect(btn!.getAttribute('aria-label')).toBe('Leash Holder at 0°');
    });

    it('slot at 90° has aria-label "Treat Pouch at 90°"', () => {
      renderBeltEditor();
      const btn = getSlotButton(90);
      expect(btn).toBeTruthy();
      expect(btn!.getAttribute('aria-label')).toBe('Treat Pouch at 90°');
    });

    it('slot at 270° has aria-label "Clicker Mount at 270°"', () => {
      renderBeltEditor();
      const btn = getSlotButton(270);
      expect(btn).toBeTruthy();
      expect(btn!.getAttribute('aria-label')).toBe('Clicker Mount at 270°');
    });

    it('slots group has aria-label "Belt slots"', () => {
      renderBeltEditor();
      const group = container.querySelector('[aria-label="Belt slots"]');
      expect(group).toBeTruthy();
    });
  });

  describe('arrow-key navigation in angular order (FR-753)', () => {
    it('ArrowRight moves focus from 0° to 90° (next in angular order)', () => {
      renderBeltEditor();
      const btn0 = getSlotButton(0)!;
      expect(btn0).toBeTruthy();

      act(() => {
        btn0.focus();
        btn0.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn0.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
        );
      });

      // After ArrowRight from 0°, next in angular order is 90°
      const slot90 = container.querySelector('[data-angle="90"]') as HTMLElement;
      expect(slot90.classList.contains('belt-slot--focused')).toBe(true);
    });

    it('ArrowLeft moves focus from 90° to 0° (previous in angular order)', () => {
      renderBeltEditor();
      const btn90 = getSlotButton(90)!;
      expect(btn90).toBeTruthy();

      act(() => {
        btn90.focus();
        btn90.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn90.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
        );
      });

      const slot0 = container.querySelector('[data-angle="0"]') as HTMLElement;
      expect(slot0.classList.contains('belt-slot--focused')).toBe(true);
    });

    it('ArrowRight wraps from last slot (270°) to first (0°)', () => {
      renderBeltEditor();
      const btn270 = getSlotButton(270)!;

      act(() => {
        btn270.focus();
        btn270.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn270.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
        );
      });

      const slot0 = container.querySelector('[data-angle="0"]') as HTMLElement;
      expect(slot0.classList.contains('belt-slot--focused')).toBe(true);
    });

    it('ArrowDown also moves to next slot (same as ArrowRight)', () => {
      renderBeltEditor();
      const btn0 = getSlotButton(0)!;

      act(() => {
        btn0.focus();
        btn0.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn0.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
        );
      });

      const slot90 = container.querySelector('[data-angle="90"]') as HTMLElement;
      expect(slot90.classList.contains('belt-slot--focused')).toBe(true);
    });

    it('ArrowUp also moves to previous slot (same as ArrowLeft)', () => {
      renderBeltEditor();
      const btn90 = getSlotButton(90)!;

      act(() => {
        btn90.focus();
        btn90.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn90.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })
        );
      });

      const slot0 = container.querySelector('[data-angle="0"]') as HTMLElement;
      expect(slot0.classList.contains('belt-slot--focused')).toBe(true);
    });
  });

  describe('group slot rendering', () => {
    it('renders a group slot with its label', () => {
      const belt = makeBelt([]);
      belt.slots = [
        {
          kind: 'group',
          label: 'E-Collar Holster',
          candidateModuleIds: ['mod-a', 'mod-b'],
          angleDeg: 45,
        },
      ];
      renderBeltEditor({ belt });

      const btn = getSlotButton(45);
      expect(btn).toBeTruthy();
      expect(btn!.getAttribute('aria-label')).toBe('E-Collar Holster at 45° (pick 1 of 2)');
    });
  });

  describe('empty belt', () => {
    it('renders belt SVG with no slot buttons when belt has no slots', () => {
      const emptyBelt = makeBelt([]);
      renderBeltEditor({ belt: emptyBelt });

      const svg = container.querySelector('.belt-editor-svg');
      expect(svg).toBeTruthy();

      const slots = container.querySelectorAll('.belt-slot');
      expect(slots).toHaveLength(0);
    });
  });

  describe('Module library panel (FR-401)', () => {
    it('renders the module library panel', () => {
      renderBeltEditor();
      const panel = container.querySelector('.module-library-panel');
      expect(panel).toBeTruthy();
    });

    it('lists all modules by name', () => {
      renderBeltEditor();
      const items = container.querySelectorAll('.module-library-item');
      expect(items).toHaveLength(3);
      const names = Array.from(items).map(
        (el) => el.querySelector('.module-library-item__name')?.textContent
      );
      expect(names).toContain('Leash Holder');
      expect(names).toContain('Treat Pouch');
      expect(names).toContain('Clicker Mount');
    });

    it('has a search/filter input', () => {
      renderBeltEditor();
      const input = container.querySelector('#module-library-filter');
      expect(input).toBeTruthy();
      expect(input!.getAttribute('type')).toBe('search');
    });

    it('each module item has a drag grip', () => {
      renderBeltEditor();
      const grips = container.querySelectorAll('.module-library-item__grip');
      expect(grips).toHaveLength(3);
    });

    it('registers a useDraggable for each module', () => {
      renderBeltEditor();
      const moduleDraggables = registeredDraggables.filter(
        (d) => d.data?.type === 'module'
      );
      expect(moduleDraggables).toHaveLength(3);
      const ids = moduleDraggables.map((d) => d.data.moduleId);
      expect(ids).toContain('mod-a');
      expect(ids).toContain('mod-b');
      expect(ids).toContain('mod-c');
    });
  });

  describe('belt canvas drop target', () => {
    it('registers belt-canvas as a droppable', () => {
      renderBeltEditor();
      const beltDroppable = registeredDroppables.find(
        (d) => d.id === 'belt-canvas'
      );
      expect(beltDroppable).toBeTruthy();
      expect(beltDroppable!.data.type).toBe('belt-canvas');
    });
  });

  describe('drag Module from library, drop at 90° (FR-402)', () => {
    it('shows angle prompt on drop, then dispatches placeSlot at confirmed angle', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ belt: makeBelt([]), dispatch });

      // Simulate dnd-kit onDragEnd: module dropped onto belt canvas
      act(() => {
        capturedMonitorHandlers.onDragEnd?.({
          active: { id: 'module-mod-a', data: { current: { type: 'module', moduleId: 'mod-a' } } },
          over: { id: 'belt-canvas', data: { current: { type: 'belt-canvas' } } },
        });
      });

      // Angle prompt should appear
      const prompt = container.querySelector('.angle-prompt');
      expect(prompt).toBeTruthy();

      // Set angle to 90° by clicking the 90° snap button
      const snapButtons = container.querySelectorAll('.angle-prompt__snap');
      const snap90 = Array.from(snapButtons).find((b) => b.textContent === '90°');
      expect(snap90).toBeTruthy();
      act(() => {
        (snap90 as HTMLElement).click();
      });

      // Click "Place" to confirm
      const confirmBtn = container.querySelector('.angle-prompt__confirm') as HTMLElement;
      expect(confirmBtn).toBeTruthy();
      act(() => {
        confirmBtn.click();
      });

      // Verify dispatch was called with placeSlot at 90°
      expect(dispatch).toHaveBeenCalledWith({
        type: 'placeSlot',
        slot: {
          kind: 'single',
          moduleId: 'mod-a',
          angleDeg: 90,
        },
      });

      // Prompt should be gone
      expect(container.querySelector('.angle-prompt')).toBeNull();
    });

    it('cancelling the angle prompt does not dispatch', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ belt: makeBelt([]), dispatch });

      act(() => {
        capturedMonitorHandlers.onDragEnd?.({
          active: { id: 'module-mod-b', data: { current: { type: 'module', moduleId: 'mod-b' } } },
          over: { id: 'belt-canvas', data: { current: { type: 'belt-canvas' } } },
        });
      });

      expect(container.querySelector('.angle-prompt')).toBeTruthy();

      const cancelBtn = container.querySelector('.angle-prompt__cancel') as HTMLElement;
      act(() => {
        cancelBtn.click();
      });

      expect(dispatch).not.toHaveBeenCalled();
      expect(container.querySelector('.angle-prompt')).toBeNull();
    });
  });

  describe('mount↔belt compatibility (FR-153)', () => {
    it('shows error when dropping a module incompatible with the belt width', () => {
      const incompatibleMod = makeModule('mod-38', 'Narrow Module', 38);
      const dispatch = vi.fn();
      renderBeltEditor({
        belt: makeBelt([]),
        modules: [MOD_A, incompatibleMod],
        dispatch,
      });

      act(() => {
        capturedMonitorHandlers.onDragEnd?.({
          active: { id: 'module-mod-38', data: { current: { type: 'module', moduleId: 'mod-38' } } },
          over: { id: 'belt-canvas', data: { current: { type: 'belt-canvas' } } },
        });
      });

      // Should NOT show angle prompt
      expect(container.querySelector('.angle-prompt')).toBeNull();

      // Should show error
      const error = container.querySelector('.belt-editor__error');
      expect(error).toBeTruthy();
      expect(error!.textContent).toContain('38mm');
      expect(error!.textContent).toContain('52mm');
      expect(error!.getAttribute('role')).toBe('alert');

      // Should NOT dispatch
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('marks incompatible modules as disabled in the library', () => {
      const incompatibleMod = makeModule('mod-38', 'Narrow Module', 38);
      renderBeltEditor({
        modules: [MOD_A, incompatibleMod],
      });

      const incompatibleItem = container.querySelector('[data-module-id="mod-38"]');
      expect(incompatibleItem).toBeTruthy();
      expect(incompatibleItem!.getAttribute('aria-disabled')).toBe('true');
      expect(incompatibleItem!.classList.contains('module-library-item--incompatible')).toBe(true);

      // Error message visible on the item
      const errorSpan = incompatibleItem!.querySelector('.module-library-item__error');
      expect(errorSpan).toBeTruthy();
      expect(errorSpan!.textContent).toContain('38mm');

      // The draggable should be registered as disabled
      const draggable = registeredDraggables.find((d) => d.id === 'module-mod-38');
      expect(draggable?.disabled).toBe(true);
    });

    it('compatible modules are not disabled', () => {
      renderBeltEditor();

      const item = container.querySelector('[data-module-id="mod-a"]');
      expect(item).toBeTruthy();
      expect(item!.getAttribute('aria-disabled')).toBe('false');
      expect(item!.classList.contains('module-library-item--incompatible')).toBe(false);
    });
  });

  describe('slot angle adjustment (FR-403)', () => {
    it('clicking edit-angle button opens angle prompt pre-filled with current angle', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ dispatch });

      // Focus the slot at 90° to reveal its action buttons
      const btn90 = getSlotButton(90)!;
      act(() => {
        btn90.focus();
        btn90.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      // Click the edit-angle button
      const editBtn = container.querySelector('[data-angle="90"] .belt-slot__edit-angle') as HTMLElement;
      expect(editBtn).toBeTruthy();
      act(() => {
        editBtn.click();
      });

      // Angle prompt should appear with initialAngle=90
      const prompt = container.querySelector('.angle-prompt');
      expect(prompt).toBeTruthy();
      const input = prompt!.querySelector('#angle-input') as HTMLInputElement;
      expect(input).toBeTruthy();
      expect(Number(input.value)).toBe(90);
    });

    it('confirming angle prompt dispatches changeSlotAngle', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ dispatch });

      // Focus slot at 90°
      const btn90 = getSlotButton(90)!;
      act(() => {
        btn90.focus();
        btn90.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      // Open angle edit
      const editBtn = container.querySelector('[data-angle="90"] .belt-slot__edit-angle') as HTMLElement;
      act(() => {
        editBtn.click();
      });

      // Change angle to 180 via snap button
      const snapButtons = container.querySelectorAll('.angle-prompt__snap');
      const snap180 = Array.from(snapButtons).find((b) => b.textContent === '180°');
      act(() => {
        (snap180 as HTMLElement).click();
      });

      // Confirm
      const confirmBtn = container.querySelector('.angle-prompt__confirm') as HTMLElement;
      act(() => {
        confirmBtn.click();
      });

      expect(dispatch).toHaveBeenCalledWith({
        type: 'changeSlotAngle',
        index: 1, // slot at 90° is at index 1
        previousAngle: 90,
        newAngle: 180,
      });

      // Prompt should be gone
      expect(container.querySelector('.angle-prompt')).toBeNull();
    });

    it('pressing Enter on a focused slot opens angle prompt', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ dispatch });

      const btn0 = getSlotButton(0)!;
      act(() => {
        btn0.focus();
        btn0.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn0.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
        );
      });

      // Angle prompt should appear
      const prompt = container.querySelector('.angle-prompt');
      expect(prompt).toBeTruthy();
      const input = prompt!.querySelector('#angle-input') as HTMLInputElement;
      expect(Number(input.value)).toBe(0);
    });

    it('cancelling angle edit does not dispatch', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ dispatch });

      const btn0 = getSlotButton(0)!;
      act(() => {
        btn0.focus();
        btn0.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      const editBtn = container.querySelector('[data-angle="0"] .belt-slot__edit-angle') as HTMLElement;
      act(() => {
        editBtn.click();
      });

      const cancelBtn = container.querySelector('.angle-prompt__cancel') as HTMLElement;
      act(() => {
        cancelBtn.click();
      });

      expect(dispatch).not.toHaveBeenCalled();
      expect(container.querySelector('.angle-prompt')).toBeNull();
    });
  });

  describe('slot removal (FR-404)', () => {
    it('clicking remove button dispatches removeSlot', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ dispatch });

      // Focus slot at 270° to reveal actions
      const btn270 = getSlotButton(270)!;
      act(() => {
        btn270.focus();
        btn270.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      // Click the remove button
      const removeBtn = container.querySelector('[data-angle="270"] .belt-slot__remove') as HTMLElement;
      expect(removeBtn).toBeTruthy();
      act(() => {
        removeBtn.click();
      });

      expect(dispatch).toHaveBeenCalledWith({
        type: 'removeSlot',
        index: 2, // slot at 270° is at index 2
        slot: { kind: 'single', moduleId: 'mod-c', angleDeg: 270 },
      });
    });

    it('pressing Delete on a focused slot dispatches removeSlot', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ dispatch });

      const btn90 = getSlotButton(90)!;
      act(() => {
        btn90.focus();
        btn90.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn90.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })
        );
      });

      expect(dispatch).toHaveBeenCalledWith({
        type: 'removeSlot',
        index: 1,
        slot: { kind: 'single', moduleId: 'mod-b', angleDeg: 90 },
      });
    });

    it('pressing Backspace on a focused slot dispatches removeSlot', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ dispatch });

      const btn0 = getSlotButton(0)!;
      act(() => {
        btn0.focus();
        btn0.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn0.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })
        );
      });

      expect(dispatch).toHaveBeenCalledWith({
        type: 'removeSlot',
        index: 0,
        slot: { kind: 'single', moduleId: 'mod-a', angleDeg: 0 },
      });
    });

    it('remove button has accessible label', () => {
      renderBeltEditor();

      const btn0 = getSlotButton(0)!;
      act(() => {
        btn0.focus();
        btn0.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      const removeBtn = container.querySelector('[data-angle="0"] .belt-slot__remove');
      expect(removeBtn).toBeTruthy();
      expect(removeBtn!.getAttribute('aria-label')).toBe('Remove Leash Holder');
    });
  });

  describe('group slot "pick 1 of N" badge (FR-452)', () => {
    it('renders a "pick 1 of N" badge on a group slot', () => {
      const belt = makeBelt([]);
      belt.slots = [
        {
          kind: 'group',
          label: 'E-Collar Holster',
          candidateModuleIds: ['mod-a', 'mod-b'],
          angleDeg: 45,
        } as Slot,
      ];
      renderBeltEditor({ belt });

      const badge = container.querySelector('.belt-slot__group-badge');
      expect(badge).toBeTruthy();
      expect(badge!.textContent).toBe('pick 1 of 2');
    });

    it('group slot has aria-label including "pick 1 of N"', () => {
      const belt = makeBelt([]);
      belt.slots = [
        {
          kind: 'group',
          label: 'Holster Options',
          candidateModuleIds: ['mod-a', 'mod-b', 'mod-c'],
          angleDeg: 120,
        } as Slot,
      ];
      renderBeltEditor({ belt });

      const btn = getSlotButton(120);
      expect(btn).toBeTruthy();
      expect(btn!.getAttribute('aria-label')).toBe('Holster Options at 120° (pick 1 of 3)');
    });

    it('group slot wrapper has belt-slot--group class', () => {
      const belt = makeBelt([]);
      belt.slots = [
        {
          kind: 'group',
          label: 'Alt Mount',
          candidateModuleIds: ['mod-a', 'mod-b'],
          angleDeg: 90,
        } as Slot,
      ];
      renderBeltEditor({ belt });

      const wrapper = container.querySelector('[data-angle="90"]');
      expect(wrapper).toBeTruthy();
      expect(wrapper!.classList.contains('belt-slot--group')).toBe(true);
    });

    it('single slots do NOT have a group badge', () => {
      renderBeltEditor();
      const badges = container.querySelectorAll('.belt-slot__group-badge');
      expect(badges).toHaveLength(0);
    });
  });

  describe('multi-select and "Group as alternatives" (FR-451)', () => {
    it('shows "Group as alternatives" button when 2+ modules are selected', () => {
      renderBeltEditor({ belt: makeBelt([]) });

      // Select two modules by clicking their checkboxes
      const checkboxes = container.querySelectorAll('.module-library-item__select');
      expect(checkboxes.length).toBeGreaterThanOrEqual(2);

      act(() => {
        (checkboxes[0] as HTMLElement).click();
      });
      // Not yet visible (only 1 selected)
      expect(container.querySelector('.module-library-panel__group-action')).toBeNull();

      act(() => {
        (checkboxes[1] as HTMLElement).click();
      });
      // Now 2 selected — button should appear
      const groupBtn = container.querySelector('.module-library-panel__group-action');
      expect(groupBtn).toBeTruthy();
      expect(groupBtn!.textContent).toContain('Group as alternatives');
      expect(groupBtn!.textContent).toContain('2');
    });

    it('clicking "Group as alternatives" opens group prompt', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ belt: makeBelt([]), dispatch });

      // Select two modules
      const checkboxes = container.querySelectorAll('.module-library-item__select');
      act(() => {
        (checkboxes[0] as HTMLElement).click();
        (checkboxes[1] as HTMLElement).click();
      });

      // Click "Group as alternatives"
      const groupBtn = container.querySelector('.module-library-panel__group-action') as HTMLElement;
      act(() => {
        groupBtn.click();
      });

      // Group prompt should appear
      const prompt = container.querySelector('.group-prompt');
      expect(prompt).toBeTruthy();

      // Should list candidate module names
      const candidates = prompt!.querySelectorAll('.group-prompt__candidates li');
      expect(candidates).toHaveLength(2);
    });

    it('confirming group prompt dispatches placeSlot with GroupSlot', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ belt: makeBelt([]), dispatch });

      // Select mod-a and mod-b
      const checkboxes = container.querySelectorAll('.module-library-item__select');
      act(() => {
        (checkboxes[0] as HTMLElement).click();
        (checkboxes[1] as HTMLElement).click();
      });

      // Open group prompt
      const groupBtn = container.querySelector('.module-library-panel__group-action') as HTMLElement;
      act(() => {
        groupBtn.click();
      });

      // Fill in label
      const labelInput = container.querySelector('#group-label-input') as HTMLInputElement;
      act(() => {
        labelInput.value = 'My Group';
        labelInput.dispatchEvent(new Event('input', { bubbles: true }));
      });

      // Select angle 90° via snap button
      const snapButtons = container.querySelectorAll('.group-prompt__snap');
      const snap90 = Array.from(snapButtons).find((b) => b.textContent === '90°');
      act(() => {
        (snap90 as HTMLElement).click();
      });

      // Confirm
      const confirmBtn = container.querySelector('.group-prompt__confirm') as HTMLElement;
      act(() => {
        confirmBtn.click();
      });

      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'placeSlot',
          slot: expect.objectContaining({
            kind: 'group',
            label: 'My Group',
            angleDeg: 90,
            candidateModuleIds: expect.arrayContaining(['mod-a', 'mod-b']),
          }),
        }),
      );

      // Prompt should be gone
      expect(container.querySelector('.group-prompt')).toBeNull();
    });

    it('cancelling group prompt does not dispatch', () => {
      const dispatch = vi.fn();
      renderBeltEditor({ belt: makeBelt([]), dispatch });

      // Select two modules
      const checkboxes = container.querySelectorAll('.module-library-item__select');
      act(() => {
        (checkboxes[0] as HTMLElement).click();
        (checkboxes[1] as HTMLElement).click();
      });

      // Open group prompt
      const groupBtn = container.querySelector('.module-library-panel__group-action') as HTMLElement;
      act(() => {
        groupBtn.click();
      });

      expect(container.querySelector('.group-prompt')).toBeTruthy();

      // Cancel
      const cancelBtn = container.querySelector('.group-prompt__cancel') as HTMLElement;
      act(() => {
        cancelBtn.click();
      });

      expect(dispatch).not.toHaveBeenCalled();
      expect(container.querySelector('.group-prompt')).toBeNull();
    });
  });

  describe('live hardware total (FR-405)', () => {
    it('renders hardware total panel when belt has slots', () => {
      renderBeltEditor();
      const panel = container.querySelector('.belt-editor__hardware-total');
      expect(panel).toBeTruthy();
      expect(panel!.getAttribute('aria-label')).toBe('Hardware total');
    });

    it('does not render hardware total when belt has no slots', () => {
      renderBeltEditor({ belt: makeBelt([]) });
      const panel = container.querySelector('.belt-editor__hardware-total');
      expect(panel).toBeNull();
    });

    it('renders a table with bolt size rows', () => {
      renderBeltEditor();
      const table = container.querySelector('.belt-editor__hardware-table');
      expect(table).toBeTruthy();

      // Check header columns
      const headers = table!.querySelectorAll('thead th');
      const headerTexts = Array.from(headers).map((h) => h.textContent);
      expect(headerTexts).toEqual(['Bolt', 'Length', 'Used', 'Unused', 'Total']);
    });

    it('shows hardware rows from modules with bolt holes', () => {
      renderBeltEditor();
      const table = container.querySelector('.belt-editor__hardware-table');
      expect(table).toBeTruthy();

      const rows = table!.querySelectorAll('tbody tr');
      // Each module has 2 mount holes (M3) + 1 belt-mount hole (M3), all M3 8mm
      // 3 modules × 3 holes = 9 total M3 bolts in one row
      expect(rows.length).toBeGreaterThanOrEqual(1);

      // Check first body row shows M3
      const firstRow = rows[0];
      const cells = firstRow.querySelectorAll('td');
      expect(cells[0].textContent).toBe('M3');
    });

    it('shows grand total in footer', () => {
      renderBeltEditor();
      const table = container.querySelector('.belt-editor__hardware-table');
      expect(table).toBeTruthy();

      const footer = table!.querySelector('tfoot td:last-child');
      expect(footer).toBeTruthy();
      // 3 modules × 3 M3 holes each = 9 total
      expect(Number(footer!.textContent)).toBe(9);
    });

    it('shows "No hardware needed." when modules have no bolt holes', () => {
      const noHoleMod = {
        ...MOD_A,
        id: 'mod-noholes',
        mount: {
          ...MOD_A.mount,
          holes: [],
          beltMountHoles: [],
        },
      };
      const belt = makeBelt([
        { kind: 'single', moduleId: 'mod-noholes', angleDeg: 0 },
      ]);
      renderBeltEditor({ belt, modules: [noHoleMod] });

      const empty = container.querySelector('.belt-editor__hardware-empty');
      expect(empty).toBeTruthy();
      expect(empty!.textContent).toBe('No hardware needed.');
    });
  });
});
