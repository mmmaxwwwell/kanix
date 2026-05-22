import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import Palette from '../../src/components/editor/Palette';
import type { Attachment } from '../../src/lib/editor/types';

let container: HTMLDivElement;

function setup() {
  container = document.createElement('div');
  document.body.appendChild(container);
}

function teardown() {
  act(() => { render(null, container); });
  container.remove();
}

afterEach(teardown);

const SAMPLE_ATTACHMENTS: Attachment[] = [
  {
    slug: 'leash-handle',
    name: 'Leash Handle',
    description: 'A leash handle',
    category: 'leash',
    scadFile: 'scad/leash-handle.scad',
    stlFile: 'leash-handle.stl',
    holes: [],
    products: [],
  },
  {
    slug: 'carabiner-clip',
    name: 'Carabiner Clip',
    description: 'A carabiner clip',
    category: 'carabiner',
    scadFile: 'scad/carabiner-clip.scad',
    stlFile: 'carabiner-clip.stl',
    holes: [],
    variants: [
      { id: 'small', label: 'Small', stlFile: 'carabiner-clip-small.stl', holes: [] },
      { id: 'large', label: 'Large', stlFile: 'carabiner-clip-large.stl', holes: [] },
    ],
    products: [],
  },
  {
    slug: 'flashlight-mount',
    name: 'Flashlight Mount',
    description: 'A light mount',
    category: 'light',
    scadFile: 'scad/flashlight-mount.scad',
    stlFile: 'flashlight-mount.stl',
    holes: [],
    products: [],
  },
];

function renderPalette(props: { attachments: Attachment[]; onSelect?: (slug: string, variantId?: string) => void }) {
  act(() => { render(<Palette {...props} />, container); });
}

function fireInput(el: HTMLInputElement, value: string) {
  act(() => {
    // Preact reads e.target.value in onInput handler
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function fireKeyDown(el: HTMLElement, key: string) {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

describe('Palette', () => {
  it('renders with an empty attachment set', () => {
    setup();
    renderPalette({ attachments: [] });

    const listbox = container.querySelector('[role="listbox"]');
    expect(listbox).toBeTruthy();
    expect(container.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(container.querySelector('input[type="search"]')).toBeTruthy();
  });

  it('renders all attachments with variants expanded as separate options (FR-300)', () => {
    setup();
    renderPalette({ attachments: SAMPLE_ATTACHMENTS });

    const options = container.querySelectorAll('[role="option"]');
    // leash-handle (1) + carabiner-clip small + large (2) + flashlight-mount (1) = 4
    expect(options).toHaveLength(4);

    const labels = Array.from(options).map((el) => el.textContent);
    expect(labels).toContain('Leash Handle');
    expect(labels).toContain('Carabiner Clip — Small');
    expect(labels).toContain('Carabiner Clip — Large');
    expect(labels).toContain('Flashlight Mount');
  });

  it('groups options by category (FR-301)', () => {
    setup();
    renderPalette({ attachments: SAMPLE_ATTACHMENTS });

    const groups = container.querySelectorAll('[role="group"]');
    expect(groups.length).toBeGreaterThanOrEqual(3);

    const groupLabels = Array.from(groups).map(
      (g) => g.getAttribute('aria-label'),
    );
    expect(groupLabels).toContain('Leash');
    expect(groupLabels).toContain('Carabiner');
    expect(groupLabels).toContain('Light');
  });

  it('has ARIA role="listbox" with role="option" children (FR-751)', () => {
    setup();
    renderPalette({ attachments: SAMPLE_ATTACHMENTS });

    const listbox = container.querySelector('[role="listbox"]');
    expect(listbox).toBeTruthy();
    expect(listbox!.getAttribute('aria-label')).toBe('Attachments');

    const options = container.querySelectorAll('[role="option"]');
    expect(options.length).toBeGreaterThan(0);
  });

  it('filter input narrows visible options', () => {
    setup();
    renderPalette({ attachments: SAMPLE_ATTACHMENTS });

    const input = container.querySelector('input[type="search"]') as HTMLInputElement;
    expect(input).toBeTruthy();

    // Initially 4 options
    expect(container.querySelectorAll('[role="option"]')).toHaveLength(4);

    // Type "flash" to filter
    fireInput(input, 'flash');

    const filtered = container.querySelectorAll('[role="option"]');
    expect(filtered).toHaveLength(1);
    expect(filtered[0].textContent).toBe('Flashlight Mount');
  });

  it('filter is case-insensitive', () => {
    setup();
    renderPalette({ attachments: SAMPLE_ATTACHMENTS });

    const input = container.querySelector('input[type="search"]') as HTMLInputElement;
    fireInput(input, 'CARABINER');

    const filtered = container.querySelectorAll('[role="option"]');
    expect(filtered).toHaveLength(2);
  });

  it('keyboard navigation: ArrowDown/ArrowUp moves active option', () => {
    setup();
    renderPalette({ attachments: SAMPLE_ATTACHMENTS });

    const listbox = container.querySelector('[role="listbox"]') as HTMLElement;
    expect(listbox).toBeTruthy();

    // No active descendant initially
    expect(listbox.getAttribute('aria-activedescendant')).toBeFalsy();

    // ArrowDown → first item
    fireKeyDown(listbox, 'ArrowDown');
    expect(listbox.getAttribute('aria-activedescendant')).toBeTruthy();

    const firstOption = container.querySelector('[role="option"][aria-selected="true"]');
    expect(firstOption).toBeTruthy();
    expect(firstOption!.textContent).toBe('Leash Handle');

    // ArrowDown → second item
    fireKeyDown(listbox, 'ArrowDown');
    const secondOption = container.querySelector('[role="option"][aria-selected="true"]');
    expect(secondOption).toBeTruthy();
    expect(secondOption!.textContent).toBe('Carabiner Clip — Small');

    // ArrowUp → back to first item
    fireKeyDown(listbox, 'ArrowUp');
    const backToFirst = container.querySelector('[role="option"][aria-selected="true"]');
    expect(backToFirst!.textContent).toBe('Leash Handle');
  });

  it('keyboard navigation: Home/End jump to first/last option', () => {
    setup();
    renderPalette({ attachments: SAMPLE_ATTACHMENTS });

    const listbox = container.querySelector('[role="listbox"]') as HTMLElement;

    // End → last item
    fireKeyDown(listbox, 'End');
    const lastOption = container.querySelector('[role="option"][aria-selected="true"]');
    expect(lastOption!.textContent).toBe('Flashlight Mount');

    // Home → first item
    fireKeyDown(listbox, 'Home');
    const firstOption = container.querySelector('[role="option"][aria-selected="true"]');
    expect(firstOption!.textContent).toBe('Leash Handle');
  });

  it('Enter key selects the active option', () => {
    setup();
    const onSelect = vi.fn();
    renderPalette({ attachments: SAMPLE_ATTACHMENTS, onSelect });

    const listbox = container.querySelector('[role="listbox"]') as HTMLElement;

    // Navigate to second item (Carabiner Clip — Small)
    fireKeyDown(listbox, 'ArrowDown');
    fireKeyDown(listbox, 'ArrowDown');
    fireKeyDown(listbox, 'Enter');

    expect(onSelect).toHaveBeenCalledWith('carabiner-clip', 'small');
  });

  it('clicking an option calls onSelect', () => {
    setup();
    const onSelect = vi.fn();
    renderPalette({ attachments: SAMPLE_ATTACHMENTS, onSelect });

    const options = container.querySelectorAll('[role="option"]');
    // Click the standalone "Leash Handle"
    act(() => { (options[0] as HTMLElement).click(); });
    expect(onSelect).toHaveBeenCalledWith('leash-handle', undefined);

    // Click a variant "Carabiner Clip — Large" (3rd option, index 2)
    act(() => { (options[2] as HTMLElement).click(); });
    expect(onSelect).toHaveBeenCalledWith('carabiner-clip', 'large');
  });
});
