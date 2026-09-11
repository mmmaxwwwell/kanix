import type { ComponentChildren } from 'preact';
import { useSignal } from '@preact/signals';
import { useDraggable } from '@dnd-kit/core';
import type { Attachment, AttachmentCategory } from '../../lib/editor/types';

export interface PaletteProps {
  attachments: Attachment[];
  onSelect?: (attachmentSlug: string, variantId?: string) => void;
}

/**
 * A palette option wrapper that participates in the parent DndContext.
 * Click still fires onSelect (accessible / mobile fallback); pointer-drag
 * enters `PlateEditor.useDndMonitor` via the `attachmentSlug` data key.
 */
function DraggableOption({
  id,
  attachmentSlug,
  variantId,
  isActive,
  onClick,
  children,
}: {
  id: string;
  attachmentSlug: string;
  variantId?: string;
  isActive: boolean;
  onClick: () => void;
  children: ComponentChildren;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette-${attachmentSlug}${variantId ? `-${variantId}` : ''}`,
    data: { type: 'attachment', attachmentSlug, variantId },
  });
  return (
    <div
      ref={setNodeRef}
      {...(attributes as unknown as Record<string, unknown>)}
      {...listeners}
      id={id}
      role="option"
      aria-selected={isActive}
      class={isDragging ? 'palette-option palette-option--dragging' : 'palette-option'}
      onClick={onClick}
    >
      {children}
    </div>
  );
}

/** Display label per category for group headings (FR-301). */
const CATEGORY_LABELS: Record<AttachmentCategory, string> = {
  leash: 'Leash',
  carabiner: 'Carabiner',
  holster: 'Holster',
  pouch: 'Pouch',
  light: 'Light',
  clicker: 'Clicker',
  'bag-mount': 'Bag Mount',
  other: 'Other',
};

/** Category display order. */
const CATEGORY_ORDER: AttachmentCategory[] = [
  'leash',
  'carabiner',
  'holster',
  'pouch',
  'light',
  'clicker',
  'bag-mount',
  'other',
];

/** A single selectable palette item — either a standalone attachment or one variant. */
interface PaletteItem {
  key: string;
  label: string;
  attachmentSlug: string;
  variantId?: string;
  category: AttachmentCategory;
}

/** Expand attachments into flat palette items (FR-300: each variant is its own option). */
function buildItems(attachments: Attachment[]): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const att of attachments) {
    if (att.variants && att.variants.length > 0) {
      for (const v of att.variants) {
        items.push({
          key: `${att.slug}/${v.id}`,
          label: `${att.name} — ${v.label}`,
          attachmentSlug: att.slug,
          variantId: v.id,
          category: att.category,
        });
      }
    } else {
      items.push({
        key: att.slug,
        label: att.name,
        attachmentSlug: att.slug,
        category: att.category,
      });
    }
  }
  return items;
}

/** Group items by category, preserving CATEGORY_ORDER. */
function groupByCategory(items: PaletteItem[]): Array<{ category: AttachmentCategory; label: string; items: PaletteItem[] }> {
  const map = new Map<AttachmentCategory, PaletteItem[]>();
  for (const item of items) {
    let list = map.get(item.category);
    if (!list) {
      list = [];
      map.set(item.category, list);
    }
    list.push(item);
  }
  return CATEGORY_ORDER
    .filter((cat) => map.has(cat))
    .map((cat) => ({ category: cat, label: CATEGORY_LABELS[cat], items: map.get(cat)! }));
}

export default function Palette({ attachments, onSelect }: PaletteProps) {
  const filter = useSignal('');
  const activeIndex = useSignal(-1);

  const allItems = buildItems(attachments);

  const visibleItems = filter.value
    ? allItems.filter((item) => item.label.toLowerCase().includes(filter.value.toLowerCase()))
    : allItems;

  const groups = groupByCategory(visibleItems);

  const flatVisible = groups.flatMap((g) => g.items);

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex.value = Math.min(activeIndex.value + 1, flatVisible.length - 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex.value = Math.max(activeIndex.value - 1, 0);
    } else if (e.key === 'Enter' && activeIndex.value >= 0) {
      e.preventDefault();
      const item = flatVisible[activeIndex.value];
      if (item) onSelect?.(item.attachmentSlug, item.variantId);
    } else if (e.key === 'Home') {
      e.preventDefault();
      activeIndex.value = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      activeIndex.value = flatVisible.length - 1;
    }
  }

  return (
    <div class="palette">
      <label for="palette-filter" class="sr-only">Filter attachments</label>
      <input
        id="palette-filter"
        type="search"
        placeholder="Filter attachments…"
        value={filter.value}
        onInput={(e) => {
          filter.value = (e.target as HTMLInputElement).value;
          activeIndex.value = -1;
        }}
        aria-controls="palette-listbox"
      />
      <div
        id="palette-listbox"
        role="listbox"
        aria-label="Attachments"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        aria-activedescendant={
          activeIndex.value >= 0 && flatVisible[activeIndex.value]
            ? `palette-option-${flatVisible[activeIndex.value].key}`
            : undefined
        }
      >
        {groups.map((group) => (
          <div key={group.category} role="group" aria-label={group.label}>
            <div class="palette-group-label" aria-hidden="true">{group.label}</div>
            {group.items.map((item) => {
              const idx = flatVisible.indexOf(item);
              return (
                <DraggableOption
                  key={item.key}
                  id={`palette-option-${item.key}`}
                  attachmentSlug={item.attachmentSlug}
                  variantId={item.variantId}
                  isActive={idx === activeIndex.value}
                  onClick={() => onSelect?.(item.attachmentSlug, item.variantId)}
                >
                  {item.label}
                </DraggableOption>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
