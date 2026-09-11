import { useSignal } from '@preact/signals';
import { useDraggable } from '@dnd-kit/core';
import type { Module } from '../../lib/editor/types';

export interface ModuleLibraryPanelProps {
  modules: Module[];
  /** Belt strap height in mm (parametric — historically 38 | 52 only). */
  beltWidth: number;
  onGroupSelected?: (moduleIds: string[]) => void;
}

/** A single draggable module entry in the library. */
function DraggableModule({
  module,
  compatible,
  selected,
  onToggleSelect,
}: {
  module: Module;
  compatible: boolean;
  selected: boolean;
  onToggleSelect: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `module-${module.id}`,
    data: { type: 'module', moduleId: module.id },
    disabled: !compatible,
  });

  return (
    <div
      ref={setNodeRef}
      class={[
        'module-library-item',
        isDragging ? 'module-library-item--dragging' : '',
        !compatible ? 'module-library-item--incompatible' : '',
        selected ? 'module-library-item--selected' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-module-id={module.id}
      aria-label={
        compatible
          ? module.name
          : `${module.name} (incompatible — requires ${module.mount.beltWidth}mm belt)`
      }
      {...(attributes as unknown as Record<string, unknown>)}
      {...listeners}
      aria-disabled={!compatible}
    >
      {compatible && (
        <input
          type="checkbox"
          class="module-library-item__select"
          checked={selected}
          aria-label={`Select ${module.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(module.id);
          }}
        />
      )}
      <span class="module-library-item__grip" aria-hidden="true">
        ⠿
      </span>
      <span class="module-library-item__name">{module.name}</span>
      <span class="module-library-item__mount">
        {module.mount.kind === 'plate' ? 'Plate' : 'Clip'} {module.mount.grid}
      </span>
      {!compatible && (
        <span class="module-library-item__error" role="alert">
          Requires {module.mount.beltWidth}mm belt
        </span>
      )}
    </div>
  );
}

export default function ModuleLibraryPanel({
  modules,
  beltWidth,
  onGroupSelected,
}: ModuleLibraryPanelProps) {
  const filter = useSignal('');
  const selectedIds = useSignal<Set<string>>(new Set());

  function toggleSelect(id: string) {
    const next = new Set(selectedIds.value);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    selectedIds.value = next;
  }

  function handleGroupAsAlternatives() {
    if (!onGroupSelected) return;
    const ids = Array.from(selectedIds.value);
    if (ids.length < 2) return;
    onGroupSelected(ids);
    selectedIds.value = new Set();
  }

  // Mountless entries (e.g. the heel-lead) aren't draggable onto a plated
  // belt slot; keep them out of the drag library.
  const draggableModules = modules.filter((m) => m.mount);
  const visibleModules = filter.value
    ? draggableModules.filter((m) =>
        m.name.toLowerCase().includes(filter.value.toLowerCase())
      )
    : draggableModules;

  const selectedCount = selectedIds.value.size;

  return (
    <div class="module-library-panel" role="region" aria-label="Module library">
      <label for="module-library-filter" class="sr-only">
        Filter modules
      </label>
      <input
        id="module-library-filter"
        type="search"
        placeholder="Filter modules…"
        value={filter.value}
        onInput={(e) => {
          filter.value = (e.target as HTMLInputElement).value;
        }}
        aria-controls="module-library-list"
      />
      {selectedCount >= 2 && (
        <button
          type="button"
          class="module-library-panel__group-action"
          onClick={handleGroupAsAlternatives}
          aria-label={`Group ${selectedCount} modules as alternatives`}
        >
          Group as alternatives ({selectedCount})
        </button>
      )}
      <div id="module-library-list" role="list" aria-label="Modules">
        {visibleModules.map((mod) => (
          <DraggableModule
            key={mod.id}
            module={mod}
            compatible={mod.mount.beltWidth === beltWidth}
            selected={selectedIds.value.has(mod.id)}
            onToggleSelect={toggleSelect}
          />
        ))}
        {visibleModules.length === 0 && (
          <div class="module-library-panel__empty">No modules found</div>
        )}
      </div>
    </div>
  );
}
