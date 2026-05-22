import { useSignal } from '@preact/signals';
import { useDraggable } from '@dnd-kit/core';
import type { Module } from '../../lib/editor/types';

export interface ModuleLibraryPanelProps {
  modules: Module[];
  beltWidth: 38 | 52;
}

/** A single draggable module entry in the library. */
function DraggableModule({
  module,
  compatible,
}: {
  module: Module;
  compatible: boolean;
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
      ]
        .filter(Boolean)
        .join(' ')}
      data-module-id={module.id}
      aria-label={
        compatible
          ? module.name
          : `${module.name} (incompatible — requires ${module.mount.beltWidth}mm belt)`
      }
      aria-disabled={!compatible}
      {...attributes}
      {...listeners}
    >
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
}: ModuleLibraryPanelProps) {
  const filter = useSignal('');

  const visibleModules = filter.value
    ? modules.filter((m) =>
        m.name.toLowerCase().includes(filter.value.toLowerCase())
      )
    : modules;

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
      <div id="module-library-list" role="list" aria-label="Modules">
        {visibleModules.map((mod) => (
          <DraggableModule
            key={mod.id}
            module={mod}
            compatible={mod.mount.beltWidth === beltWidth}
          />
        ))}
        {visibleModules.length === 0 && (
          <div class="module-library-panel__empty">No modules found</div>
        )}
      </div>
    </div>
  );
}
