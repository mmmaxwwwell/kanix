import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import type { Belt, Module, SingleSlot } from '../../src/lib/editor/types';
import type { Action } from '../../src/lib/editor/actions';
import BeltEditor from '../../src/components/editor/BeltEditor';

// -- Test fixtures --

function makeModule(id: string, name: string): Module {
  return {
    id,
    name,
    mount: {
      kind: 'plate',
      slug: 'plate-3x2-52x12',
      name: 'Test Plate',
      grid: '3x2',
      thickness: 12,
      beltWidth: 52,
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
      const group = container.querySelector('[role="group"]');
      expect(group).toBeTruthy();
      expect(group!.getAttribute('aria-label')).toBe('Belt slots');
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
});
