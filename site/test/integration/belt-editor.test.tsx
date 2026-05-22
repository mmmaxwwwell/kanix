import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import type { Belt, Module, SingleSlot } from '../../src/lib/editor/types';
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
      holes: [],
      beltMountHoles: [],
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
}>) {
  const props = {
    belt: overrides?.belt ?? THREE_SLOT_BELT,
    modules: overrides?.modules ?? MODULES,
    dispatch: overrides?.dispatch ?? vi.fn(),
  };
  act(() => {
    render(<BeltEditor {...props} />, container);
  });
  return props;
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
      expect(rect).toBeTruthy();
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
    it('renders 3 slot buttons', () => {
      renderBeltEditor();
      const buttons = container.querySelectorAll('.belt-slot');
      expect(buttons).toHaveLength(3);
    });

    it('positions each slot at its angle', () => {
      renderBeltEditor();
      const buttons = container.querySelectorAll('.belt-slot');
      const angles = Array.from(buttons).map((b) =>
        Number(b.getAttribute('data-angle'))
      );
      expect(angles).toContain(0);
      expect(angles).toContain(90);
      expect(angles).toContain(270);
    });
  });

  describe('ARIA accessible names (FR-753)', () => {
    it('each slot has role="button"', () => {
      renderBeltEditor();
      const buttons = container.querySelectorAll('.belt-slot');
      for (const btn of buttons) {
        expect(btn.getAttribute('role')).toBe('button');
      }
    });

    it('slot at 0° has aria-label "Leash Holder at 0°"', () => {
      renderBeltEditor();
      const btn = container.querySelector('[data-angle="0"]');
      expect(btn).toBeTruthy();
      expect(btn!.getAttribute('aria-label')).toBe('Leash Holder at 0°');
    });

    it('slot at 90° has aria-label "Treat Pouch at 90°"', () => {
      renderBeltEditor();
      const btn = container.querySelector('[data-angle="90"]');
      expect(btn).toBeTruthy();
      expect(btn!.getAttribute('aria-label')).toBe('Treat Pouch at 90°');
    });

    it('slot at 270° has aria-label "Clicker Mount at 270°"', () => {
      renderBeltEditor();
      const btn = container.querySelector('[data-angle="270"]');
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
      const btn0 = container.querySelector('[data-angle="0"]') as HTMLElement;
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
      const btn90 = container.querySelector('[data-angle="90"]') as HTMLElement;
      expect(btn90.classList.contains('belt-slot--focused')).toBe(true);
    });

    it('ArrowLeft moves focus from 90° to 0° (previous in angular order)', () => {
      renderBeltEditor();
      const btn90 = container.querySelector('[data-angle="90"]') as HTMLElement;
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

      const btn0 = container.querySelector('[data-angle="0"]') as HTMLElement;
      expect(btn0.classList.contains('belt-slot--focused')).toBe(true);
    });

    it('ArrowRight wraps from last slot (270°) to first (0°)', () => {
      renderBeltEditor();
      const btn270 = container.querySelector('[data-angle="270"]') as HTMLElement;

      act(() => {
        btn270.focus();
        btn270.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn270.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
        );
      });

      const btn0 = container.querySelector('[data-angle="0"]') as HTMLElement;
      expect(btn0.classList.contains('belt-slot--focused')).toBe(true);
    });

    it('ArrowDown also moves to next slot (same as ArrowRight)', () => {
      renderBeltEditor();
      const btn0 = container.querySelector('[data-angle="0"]') as HTMLElement;

      act(() => {
        btn0.focus();
        btn0.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn0.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
        );
      });

      const btn90 = container.querySelector('[data-angle="90"]') as HTMLElement;
      expect(btn90.classList.contains('belt-slot--focused')).toBe(true);
    });

    it('ArrowUp also moves to previous slot (same as ArrowLeft)', () => {
      renderBeltEditor();
      const btn90 = container.querySelector('[data-angle="90"]') as HTMLElement;

      act(() => {
        btn90.focus();
        btn90.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        btn90.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })
        );
      });

      const btn0 = container.querySelector('[data-angle="0"]') as HTMLElement;
      expect(btn0.classList.contains('belt-slot--focused')).toBe(true);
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

      const btn = container.querySelector('[data-angle="45"]');
      expect(btn).toBeTruthy();
      expect(btn!.getAttribute('aria-label')).toBe('E-Collar Holster at 45°');
    });
  });

  describe('empty belt', () => {
    it('renders belt SVG with no slot buttons when belt has no slots', () => {
      const emptyBelt = makeBelt([]);
      renderBeltEditor({ belt: emptyBelt });

      const svg = container.querySelector('.belt-editor-svg');
      expect(svg).toBeTruthy();

      const buttons = container.querySelectorAll('.belt-slot');
      expect(buttons).toHaveLength(0);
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
});
