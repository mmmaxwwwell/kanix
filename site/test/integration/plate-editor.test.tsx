import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import type { Mount, Attachment, AttachmentPlacement } from '../../src/lib/editor/types';
import type { Action } from '../../src/lib/editor/actions';

/**
 * dnd-kit hooks rely on DOM measurement (getBoundingClientRect) which
 * returns zeros in jsdom. We mock useDroppable and useDndMonitor to:
 *   1. verify the component wires hooks correctly (correct IDs and data),
 *   2. capture the onDragEnd handler so we can invoke it with mock events,
 *   3. avoid DndContext dependency in the test harness.
 */
let capturedMonitorHandlers: Record<string, Function> = {};
const registeredDroppables: Array<{ id: string; data: any }> = [];

vi.mock('@dnd-kit/core', () => ({
  useDroppable: ({ id, data }: { id: string; data: any }) => {
    registeredDroppables.push({ id, data });
    return {
      setNodeRef: () => {},
      isOver: false,
      active: null,
      over: null,
    };
  },
  useDndMonitor: (handlers: Record<string, Function>) => {
    capturedMonitorHandlers = handlers;
  },
}));

// Import after mock so the mock is in place
const { default: PlateEditor } = await import(
  '../../src/components/editor/PlateEditor'
);

// -- Test fixtures --

function makeMountHole(col1: number, row1: number, x: number, y: number) {
  return {
    name: `bolt_${col1}_${row1}`,
    x,
    y,
    z: 0,
    normal: [0, 0, 1] as [number, number, number],
    boltSize: 'M3',
  };
}

const MOCK_MOUNT: Mount = {
  kind: 'plate',
  slug: 'plate-3x2-52x12',
  name: 'Test Plate 3x2',
  grid: '3x2',
  thickness: 12,
  beltWidth: 52,
  scadFile: 'scad/plate-3x2.scad',
  stlFile: 'plate-3x2.stl',
  holes: [
    makeMountHole(1, 1, 0, 0),
    makeMountHole(2, 1, 10, 0),
    makeMountHole(3, 1, 20, 0),
    makeMountHole(1, 2, 0, 10),
    makeMountHole(2, 2, 10, 10),
    makeMountHole(3, 2, 20, 10),
  ],
  beltMountHoles: [],
};

const MOCK_ATTACHMENT: Attachment = {
  slug: 'test-clip',
  name: 'Test Clip',
  description: 'A test clip',
  category: 'carabiner',
  scadFile: 'scad/test-clip.scad',
  stlFile: 'test-clip.stl',
  holes: [
    { name: 'bolt_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
    { name: 'bolt_2', x: 10, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
  ],
  products: [],
};

const MOCK_ATTACHMENT_WITH_VARIANTS: Attachment = {
  slug: 'test-clip',
  name: 'Test Clip',
  description: 'A test clip',
  category: 'carabiner',
  scadFile: 'scad/test-clip.scad',
  stlFile: 'test-clip.stl',
  holes: [
    { name: 'bolt_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
  ],
  variants: [
    { id: 'small', label: 'Small', stlFile: 'test-clip-small.stl', holes: [
      { name: 'bolt_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
    ] },
    { id: 'large', label: 'Large', stlFile: 'test-clip-large.stl', holes: [
      { name: 'bolt_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
    ] },
  ],
  products: [],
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

function renderPlateEditor(overrides?: Partial<{
  mount: Mount;
  moduleId: string;
  attachments: Attachment[];
  placements: AttachmentPlacement[];
  dispatch: (a: Action) => void;
}>) {
  const props = {
    mount: overrides?.mount ?? MOCK_MOUNT,
    moduleId: overrides?.moduleId ?? 'mod-1',
    attachments: overrides?.attachments ?? [MOCK_ATTACHMENT],
    placements: overrides?.placements ?? [],
    dispatch: overrides?.dispatch ?? vi.fn(),
  };
  act(() => {
    render(<PlateEditor {...props} />, container);
  });
  return props;
}

// -- Tests --

beforeEach(() => {
  setup();
  capturedMonitorHandlers = {};
  registeredDroppables.length = 0;
});

afterEach(teardown);

describe('PlateEditor', () => {
  describe('ARIA structure (FR-752)', () => {
    it('renders role="grid" with aria-label', () => {
      renderPlateEditor();
      const grid = container.querySelector('[role="grid"]');
      expect(grid).toBeTruthy();
      expect(grid!.getAttribute('aria-label')).toBe('Test Plate 3x2 plate grid');
    });

    it('renders role="row" elements for each row', () => {
      renderPlateEditor();
      const rows = container.querySelectorAll('[role="row"]');
      // 3x2 grid = 2 rows
      expect(rows).toHaveLength(2);
    });

    it('renders role="gridcell" elements for each cell', () => {
      renderPlateEditor();
      const cells = container.querySelectorAll('[role="gridcell"]');
      // 3 cols x 2 rows = 6 cells
      expect(cells).toHaveLength(6);
    });

    it('each gridcell has an aria-label with 1-indexed coordinates', () => {
      renderPlateEditor();
      const cells = container.querySelectorAll('[role="gridcell"]');
      const labels = Array.from(cells).map((c) => c.getAttribute('aria-label'));
      expect(labels).toContain('Cell 1, 1');
      expect(labels).toContain('Cell 3, 2');
    });
  });

  describe('bolt-hole circles (FR-350)', () => {
    it('renders a bolt-hole SVG circle for each mount hole', () => {
      renderPlateEditor();
      const boltHoles = container.querySelectorAll('.bolt-hole');
      // 6 mount holes → 6 bolt-hole SVGs
      expect(boltHoles).toHaveLength(6);
    });

    it('bolt-hole SVGs contain a circle element', () => {
      renderPlateEditor();
      const boltHole = container.querySelector('.bolt-hole');
      expect(boltHole).toBeTruthy();
      const circle = boltHole!.querySelector('circle');
      expect(circle).toBeTruthy();
    });
  });

  describe('hit targets (FR-305)', () => {
    it('each cell has min-width and min-height >= 44px', () => {
      renderPlateEditor();
      const cells = container.querySelectorAll('[role="gridcell"]');
      for (const cell of cells) {
        const style = (cell as HTMLElement).style;
        expect(style.minWidth).toBe('44px');
        expect(style.minHeight).toBe('44px');
      }
    });
  });

  describe('droppable cells (FR-302, FR-303, FR-304)', () => {
    it('registers a droppable for each cell with correct data', () => {
      renderPlateEditor();
      // 6 cells = 6 droppable registrations
      expect(registeredDroppables.length).toBe(6);

      const first = registeredDroppables.find((d) => d.id === 'plate-cell-0-0');
      expect(first).toBeTruthy();
      expect(first!.data).toEqual({ type: 'plate-cell', row: 0, col: 0 });

      const last = registeredDroppables.find((d) => d.id === 'plate-cell-1-2');
      expect(last).toBeTruthy();
      expect(last!.data).toEqual({ type: 'plate-cell', row: 1, col: 2 });
    });
  });

  describe('drop dispatches placeAttachment (FR-352)', () => {
    it('dispatches placeAttachment with correct placement on drag end', () => {
      const dispatch = vi.fn();
      renderPlateEditor({ dispatch });

      // Simulate a drag from palette item to cell (1, 0) via captured handler
      expect(capturedMonitorHandlers.onDragEnd).toBeDefined();

      act(() => {
        capturedMonitorHandlers.onDragEnd({
          active: {
            id: 'palette-test-clip',
            data: {
              current: { attachmentSlug: 'test-clip' },
            },
          },
          over: {
            id: 'plate-cell-0-1',
            data: {
              current: { type: 'plate-cell', row: 0, col: 1 },
            },
          },
        });
      });

      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(dispatch).toHaveBeenCalledWith({
        type: 'placeAttachment',
        moduleId: 'mod-1',
        placement: {
          attachmentSlug: 'test-clip',
          variantId: undefined,
          originCell: { row: 0, col: 1 },
          rotation: 0,
        },
      });
    });

    it('dispatches with variantId when active item has one', () => {
      const dispatch = vi.fn();
      renderPlateEditor({ dispatch });

      act(() => {
        capturedMonitorHandlers.onDragEnd({
          active: {
            id: 'palette-test-clip/small',
            data: {
              current: { attachmentSlug: 'test-clip', variantId: 'small' },
            },
          },
          over: {
            id: 'plate-cell-1-2',
            data: {
              current: { type: 'plate-cell', row: 1, col: 2 },
            },
          },
        });
      });

      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          placement: expect.objectContaining({
            attachmentSlug: 'test-clip',
            variantId: 'small',
            originCell: { row: 1, col: 2 },
          }),
        }),
      );
    });

    it('does not dispatch when dropped outside a cell', () => {
      const dispatch = vi.fn();
      renderPlateEditor({ dispatch });

      act(() => {
        capturedMonitorHandlers.onDragEnd({
          active: {
            id: 'palette-test-clip',
            data: { current: { attachmentSlug: 'test-clip' } },
          },
          over: null,
        });
      });

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('does not dispatch when active item has no attachmentSlug', () => {
      const dispatch = vi.fn();
      renderPlateEditor({ dispatch });

      act(() => {
        capturedMonitorHandlers.onDragEnd({
          active: {
            id: 'some-other',
            data: { current: {} },
          },
          over: {
            id: 'plate-cell-0-0',
            data: { current: { type: 'plate-cell', row: 0, col: 0 } },
          },
        });
      });

      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  describe('grid dimensions', () => {
    it('renders correct number of cells for a 4x3 grid', () => {
      const mount4x3: Mount = {
        ...MOCK_MOUNT,
        grid: '4x3',
        holes: [],
      };
      renderPlateEditor({ mount: mount4x3 });

      const cells = container.querySelectorAll('[role="gridcell"]');
      expect(cells).toHaveLength(12); // 4 cols x 3 rows

      const rows = container.querySelectorAll('[role="row"]');
      expect(rows).toHaveLength(3);
    });
  });

  describe('R key rotates focused attachment (FR-353)', () => {
    it('dispatches rotateAttachment cycling 0 → 90 when R is pressed on a focused placement', () => {
      const dispatch = vi.fn();
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 0, col: 0 }, rotation: 0 },
      ];
      renderPlateEditor({ dispatch, placements });

      // Find the cell with the placement and focus it
      const cell = container.querySelector('[role="gridcell"][data-row="0"][data-col="0"]') as HTMLElement;
      expect(cell).toBeTruthy();

      act(() => {
        cell.focus();
        cell.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      // Press R key on the wrapper div (keydown bubbles up)
      act(() => {
        const keyEvent = new KeyboardEvent('keydown', { key: 'R', bubbles: true });
        cell.dispatchEvent(keyEvent);
      });

      expect(dispatch).toHaveBeenCalledWith({
        type: 'rotateAttachment',
        moduleId: 'mod-1',
        index: 0,
        previousRotation: 0,
        newRotation: 90,
      });
    });

    it('cycles rotation 270 → 0', () => {
      const dispatch = vi.fn();
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 0, col: 1 }, rotation: 270 },
      ];
      renderPlateEditor({ dispatch, placements });

      const cell = container.querySelector('[role="gridcell"][data-row="0"][data-col="1"]') as HTMLElement;
      act(() => {
        cell.focus();
        cell.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
      });

      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'rotateAttachment',
          previousRotation: 270,
          newRotation: 0,
        }),
      );
    });
  });

  describe('Delete/Backspace removes focused attachment (FR-354)', () => {
    it('dispatches removeAttachment when Delete is pressed on a focused placement', () => {
      const dispatch = vi.fn();
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 0, col: 0 }, rotation: 0 },
      ];
      renderPlateEditor({ dispatch, placements });

      const cell = container.querySelector('[role="gridcell"][data-row="0"][data-col="0"]') as HTMLElement;
      act(() => {
        cell.focus();
        cell.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
      });

      expect(dispatch).toHaveBeenCalledWith({
        type: 'removeAttachment',
        moduleId: 'mod-1',
        index: 0,
        placement: placements[0],
      });
    });

    it('dispatches removeAttachment when Backspace is pressed', () => {
      const dispatch = vi.fn();
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 1, col: 2 }, rotation: 90 },
      ];
      renderPlateEditor({ dispatch, placements });

      const cell = container.querySelector('[role="gridcell"][data-row="1"][data-col="2"]') as HTMLElement;
      act(() => {
        cell.focus();
        cell.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
      });

      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'removeAttachment',
          index: 0,
          placement: placements[0],
        }),
      );
    });
  });

  describe('click opens edit panel with variant dropdown (FR-355)', () => {
    it('opens an edit panel dialog when a placed attachment is clicked', () => {
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 0, col: 0 }, rotation: 0 },
      ];
      renderPlateEditor({ placements, attachments: [MOCK_ATTACHMENT_WITH_VARIANTS] });

      const cell = container.querySelector('[role="gridcell"][data-row="0"][data-col="0"]') as HTMLElement;
      act(() => {
        cell.click();
      });

      const panel = container.querySelector('[role="dialog"]');
      expect(panel).toBeTruthy();
      expect(panel!.getAttribute('aria-label')).toContain('Test Clip');
    });

    it('edit panel contains a variant dropdown with options', () => {
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 0, col: 0 }, rotation: 0, variantId: 'small' },
      ];
      renderPlateEditor({ placements, attachments: [MOCK_ATTACHMENT_WITH_VARIANTS] });

      const cell = container.querySelector('[role="gridcell"][data-row="0"][data-col="0"]') as HTMLElement;
      act(() => {
        cell.click();
      });

      const select = container.querySelector('select') as HTMLSelectElement;
      expect(select).toBeTruthy();
      const options = Array.from(select.querySelectorAll('option'));
      // Default + Small + Large = 3 options
      expect(options).toHaveLength(3);
      expect(options.map((o) => o.textContent)).toContain('Small');
      expect(options.map((o) => o.textContent)).toContain('Large');
    });

    it('dispatches swapVariant when variant is changed in dropdown', () => {
      const dispatch = vi.fn();
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 0, col: 0 }, rotation: 0, variantId: 'small' },
      ];
      renderPlateEditor({ dispatch, placements, attachments: [MOCK_ATTACHMENT_WITH_VARIANTS] });

      // Click cell to open edit panel
      const cell = container.querySelector('[role="gridcell"][data-row="0"][data-col="0"]') as HTMLElement;
      act(() => {
        cell.click();
      });

      const select = container.querySelector('select') as HTMLSelectElement;
      expect(select).toBeTruthy();

      // Change to 'large'
      act(() => {
        select.value = 'large';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });

      expect(dispatch).toHaveBeenCalledWith({
        type: 'swapVariant',
        moduleId: 'mod-1',
        index: 0,
        previousVariantId: 'small',
        newVariantId: 'large',
      });
    });

    it('closes edit panel when close button is clicked', () => {
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 0, col: 0 }, rotation: 0 },
      ];
      renderPlateEditor({ placements, attachments: [MOCK_ATTACHMENT_WITH_VARIANTS] });

      const cell = container.querySelector('[role="gridcell"][data-row="0"][data-col="0"]') as HTMLElement;
      act(() => {
        cell.click();
      });

      expect(container.querySelector('[role="dialog"]')).toBeTruthy();

      const closeBtn = container.querySelector('[aria-label="Close edit panel"]') as HTMLElement;
      act(() => {
        closeBtn.click();
      });

      expect(container.querySelector('[role="dialog"]')).toBeFalsy();
    });
  });

  describe('hardware count (FR-356)', () => {
    it('displays live hardware count with 0 used / N total when no placements', () => {
      renderPlateEditor();
      const hwCount = container.querySelector('.hardware-count');
      expect(hwCount).toBeTruthy();
      expect(hwCount!.textContent).toContain('0 used');
      expect(hwCount!.textContent).toContain('6 total');
    });

    it('updates used count when placements are present', () => {
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 0, col: 0 }, rotation: 0 },
      ];
      renderPlateEditor({ placements });
      const hwCount = container.querySelector('.hardware-count');
      expect(hwCount).toBeTruthy();
      // test-clip has 2 holes at (0,0) and (10,0); placed at cell (0,0)
      // bolt_1 at (0,0) aligns with mount hole bolt_1_1 at (0,0)
      // bolt_2 at (10,0) aligns with mount hole bolt_2_1 at (10,0)
      // So 2 used out of 6 total
      expect(hwCount!.textContent).toContain('2 used');
      expect(hwCount!.textContent).toContain('6 total');
    });

    it('hardware count section has aria-live="polite" for accessibility', () => {
      renderPlateEditor();
      const hwCount = container.querySelector('.hardware-count');
      expect(hwCount!.getAttribute('aria-live')).toBe('polite');
    });
  });

  describe('FR-754: aria-live announcements', () => {
    it('has an aria-live="polite" announcer region', () => {
      renderPlateEditor();
      const announcer = container.querySelector('[data-testid="plate-editor-announcer"]');
      expect(announcer).toBeTruthy();
      expect(announcer!.getAttribute('aria-live')).toBe('polite');
      expect(announcer!.getAttribute('role')).toBe('status');
      expect(announcer!.getAttribute('aria-atomic')).toBe('true');
    });

    it('announces placement with validation info on drop', () => {
      const dispatch = vi.fn();
      renderPlateEditor({ dispatch });

      act(() => {
        capturedMonitorHandlers.onDragEnd({
          active: {
            id: 'palette-test-clip',
            data: {
              current: { attachmentSlug: 'test-clip' },
            },
          },
          over: {
            id: 'plate-cell-0-0',
            data: {
              current: { type: 'plate-cell', row: 0, col: 0 },
            },
          },
        });
      });

      const announcer = container.querySelector('[data-testid="plate-editor-announcer"]');
      expect(announcer!.textContent).toContain('Test Clip placed at row 1 column 1');
      expect(announcer!.textContent).toContain('bolts aligned');
    });

    it('announces rotation with bolt alignment info on R key', () => {
      const dispatch = vi.fn();
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 0, col: 0 }, rotation: 0 },
      ];
      renderPlateEditor({ dispatch, placements });

      const cell = container.querySelector('[role="gridcell"][data-row="0"][data-col="0"]') as HTMLElement;
      act(() => {
        cell.focus();
        cell.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'R', bubbles: true }));
      });

      const announcer = container.querySelector('[data-testid="plate-editor-announcer"]');
      expect(announcer!.textContent).toContain('Test Clip rotated to 90°');
      expect(announcer!.textContent).toContain('bolts aligned');
    });

    it('announces removal on Delete key', () => {
      const dispatch = vi.fn();
      const placements: AttachmentPlacement[] = [
        { attachmentSlug: 'test-clip', originCell: { row: 0, col: 0 }, rotation: 0 },
      ];
      renderPlateEditor({ dispatch, placements });

      const cell = container.querySelector('[role="gridcell"][data-row="0"][data-col="0"]') as HTMLElement;
      act(() => {
        cell.focus();
        cell.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      });

      act(() => {
        cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
      });

      const announcer = container.querySelector('[data-testid="plate-editor-announcer"]');
      expect(announcer!.textContent).toContain('Test Clip removed from row 1 column 1');
    });
  });

  describe('FR-755: shape+color distinction on alignment dots', () => {
    it('uses a checkmark path for aligned holes (not a circle)', () => {
      renderPlateEditor();

      // Trigger a drag-over to produce preview dots
      act(() => {
        capturedMonitorHandlers.onDragOver({
          active: {
            id: 'palette-test-clip',
            data: {
              current: { attachmentSlug: 'test-clip' },
            },
          },
          over: {
            id: 'plate-cell-0-0',
            data: {
              current: { type: 'plate-cell', row: 0, col: 0 },
            },
          },
        });
      });

      const alignedDots = container.querySelectorAll('.alignment-dot--aligned');
      expect(alignedDots.length).toBeGreaterThan(0);
      const path = alignedDots[0].querySelector('path');
      expect(path).toBeTruthy();
      // Checkmark shape: contains "l3 3" (diagonal down-right stroke)
      expect(path!.getAttribute('d')).toContain('l3 3');
      expect(path!.getAttribute('stroke')).toBe('#22c55e');
    });

    it('uses an X path for unaligned holes (not a circle)', () => {
      // Use an attachment where the second hole lands between mount holes,
      // producing an unaligned preview dot on the nearest cell.
      const misalignedAttachment: Attachment = {
        slug: 'misaligned-clip',
        name: 'Misaligned Clip',
        description: 'Clip with off-grid holes',
        category: 'carabiner',
        scadFile: 'scad/misaligned-clip.scad',
        stlFile: 'misaligned-clip.stl',
        holes: [
          { name: 'bolt_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
          { name: 'bolt_2', x: 15, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        ],
        products: [],
      };
      renderPlateEditor({ attachments: [MOCK_ATTACHMENT, misalignedAttachment] });

      // Trigger a drag-over with the misaligned attachment
      act(() => {
        capturedMonitorHandlers.onDragOver({
          active: {
            id: 'palette-misaligned-clip',
            data: {
              current: { attachmentSlug: 'misaligned-clip' },
            },
          },
          over: {
            id: 'plate-cell-0-0',
            data: {
              current: { type: 'plate-cell', row: 0, col: 0 },
            },
          },
        });
      });

      const unalignedDots = container.querySelectorAll('.alignment-dot--unaligned');
      expect(unalignedDots.length).toBeGreaterThan(0);
      const path = unalignedDots[0].querySelector('path');
      expect(path).toBeTruthy();
      // X shape: two crossing lines
      expect(path!.getAttribute('stroke')).toBe('#ef4444');
    });
  });
});
