import { useSignal } from '@preact/signals';
import { DndContext, useDroppable, useDndMonitor } from '@dnd-kit/core';
import type { Belt, Slot, Module, HoleSpec } from '../../lib/editor/types';
import type { Action } from '../../lib/editor/actions';
import { hardwareList, type HardwareRow } from '../../lib/editor/hardware-list';
import ModuleLibraryPanel from './ModuleLibraryPanel';
import AnglePrompt from './AnglePrompt';
import GroupPrompt from './GroupPrompt';

export interface BeltEditorProps {
  belt: Belt;
  modules: Module[];
  dispatch: (action: Action) => void;
  attachmentRegistry?: Map<string, { holes: HoleSpec[]; variants?: Array<{ id: string; holes: HoleSpec[] }> }>;
}

// SVG intrinsic coordinate system (matches BeltLayoutPanel.astro)
const VB = 100;
const CX = 50;
const CY = 50;
const R = 38;
const SLOT_R = 3;

/** Angle tick marks for the scale ring. */
const SCALE_TICKS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
const MAJOR_TICKS = [0, 90, 180, 270];

/** Get (x, y) on the belt ellipse for a given angle in degrees.
 *  0° = front (top), clockwise. */
function angleToXY(angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: CX + R * Math.sin(rad),
    y: CY - R * Math.cos(rad),
  };
}

/** Sort slots by angleDeg ascending for keyboard navigation. */
function sortedSlotIndices(slots: Slot[]): number[] {
  return slots
    .map((_, i) => i)
    .sort((a, b) => slots[a].angleDeg - slots[b].angleDeg);
}

/** Resolve a module name for a slot. */
function slotLabel(slot: Slot, modules: Module[]): string {
  if (slot.kind === 'group') {
    return slot.label;
  }
  const mod = modules.find((m) => m.id === slot.moduleId);
  return mod?.name ?? 'Unknown Module';
}

/** Check whether a module's mount is compatible with the belt width (FR-150, FR-151, FR-153). */
function isModuleCompatible(mod: Module, beltWidth: 38 | 52): boolean {
  return mod.mount.beltWidth === beltWidth;
}

/** Inner component that uses dnd hooks (must be inside DndContext). */
function BeltEditorInner({ belt, modules, dispatch, attachmentRegistry }: BeltEditorProps) {
  const focusedSlotIndex = useSignal<number>(-1);
  const pendingDrop = useSignal<{ moduleId: string } | null>(null);
  const dropError = useSignal<string | null>(null);
  /** Index of the slot whose angle is being edited (FR-403). */
  const editingSlotIndex = useSignal<number>(-1);
  /** Module IDs pending group creation (FR-451). */
  const pendingGroupModuleIds = useSignal<string[] | null>(null);
  /** FR-754: polite aria-live announcements for slot events. */
  const announcement = useSignal<string>('');

  const angularOrder = sortedSlotIndices(belt.slots);

  const { setNodeRef: setDropRef } = useDroppable({
    id: 'belt-canvas',
    data: { type: 'belt-canvas' },
  });

  function handleSlotKeyDown(e: KeyboardEvent, slotIndex: number) {
    // FR-404: Delete/Backspace removes the focused slot
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const slot = belt.slots[slotIndex];
      const name = slotLabel(slot, modules);
      dispatch({
        type: 'removeSlot',
        index: slotIndex,
        slot,
      });
      focusedSlotIndex.value = -1;
      // FR-754: announce removal
      announcement.value = `${name} removed from belt`;
      return;
    }

    // FR-403: Enter opens angle editing for the focused slot
    if (e.key === 'Enter') {
      e.preventDefault();
      editingSlotIndex.value = slotIndex;
      return;
    }

    const posInOrder = angularOrder.indexOf(slotIndex);
    if (posInOrder === -1) return;

    let nextPos = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      nextPos = (posInOrder + 1) % angularOrder.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      nextPos = (posInOrder - 1 + angularOrder.length) % angularOrder.length;
    }

    if (nextPos >= 0) {
      const nextSlotIndex = angularOrder[nextPos];
      focusedSlotIndex.value = nextSlotIndex;
      const el = document.querySelector(
        `[data-slot-index="${nextSlotIndex}"]`
      ) as HTMLElement | null;
      el?.focus();
    }
  }

  /** FR-404: Remove a slot by index. */
  function handleRemoveSlot(slotIndex: number) {
    const slot = belt.slots[slotIndex];
    const name = slotLabel(slot, modules);
    dispatch({
      type: 'removeSlot',
      index: slotIndex,
      slot,
    });
    focusedSlotIndex.value = -1;
    // FR-754: announce removal
    announcement.value = `${name} removed from belt`;
  }

  /** FR-403: Open angle edit prompt for a slot. */
  function handleEditAngle(slotIndex: number) {
    editingSlotIndex.value = slotIndex;
  }

  /** FR-403: Confirm new angle for an existing slot. */
  function handleAngleEditConfirm(newAngle: number) {
    const idx = editingSlotIndex.value;
    if (idx < 0 || idx >= belt.slots.length) return;
    const name = slotLabel(belt.slots[idx], modules);
    dispatch({
      type: 'changeSlotAngle',
      index: idx,
      previousAngle: belt.slots[idx].angleDeg,
      newAngle,
    });
    editingSlotIndex.value = -1;
    // FR-754: announce angle change
    announcement.value = `${name} moved to ${newAngle} degrees on belt`;
  }

  function handleAngleEditCancel() {
    editingSlotIndex.value = -1;
  }

  /** FR-405: Compute live hardware total. */
  function computeHardwareTotal(): HardwareRow[] {
    const registry = attachmentRegistry ?? new Map();
    const result = hardwareList(belt, modules, registry);
    return result.rows;
  }

  useDndMonitor({
    onDragEnd(event) {
      dropError.value = null;

      const overData = event.over?.data?.current;
      if (!overData || overData.type !== 'belt-canvas') return;

      const activeData = event.active.data.current;
      if (!activeData?.moduleId) return;

      const moduleId = activeData.moduleId as string;
      const mod = modules.find((m) => m.id === moduleId);
      if (!mod) return;

      // FR-153: enforce mount↔belt compatibility
      if (!isModuleCompatible(mod, belt.width)) {
        dropError.value = `Cannot place "${mod.name}": mount requires ${mod.mount.beltWidth}mm belt, but this belt is ${belt.width}mm`;
        return;
      }

      // Show angle prompt (FR-402)
      pendingDrop.value = { moduleId };
    },

    onDragCancel() {
      dropError.value = null;
    },
  });

  function handleAngleConfirm(angleDeg: number) {
    if (!pendingDrop.value) return;
    const mod = modules.find((m) => m.id === pendingDrop.value!.moduleId);
    const name = mod?.name ?? 'Module';
    dispatch({
      type: 'placeSlot',
      slot: {
        kind: 'single',
        moduleId: pendingDrop.value.moduleId,
        angleDeg,
      },
    });
    pendingDrop.value = null;
    // FR-754: announce placement on belt
    announcement.value = `Module '${name}' placed at ${angleDeg} degrees on belt`;
  }

  function handleAngleCancel() {
    pendingDrop.value = null;
  }

  /** FR-451: Handle "Group as alternatives" from the library panel. */
  function handleGroupSelected(moduleIds: string[]) {
    if (moduleIds.length < 2) return;
    pendingGroupModuleIds.value = moduleIds;
  }

  /** FR-450: Confirm group creation with label + angle. */
  function handleGroupConfirm(label: string, angleDeg: number) {
    if (!pendingGroupModuleIds.value) return;
    dispatch({
      type: 'placeSlot',
      slot: {
        kind: 'group',
        label,
        candidateModuleIds: pendingGroupModuleIds.value,
        angleDeg,
      },
    });
    // FR-754: announce group placement
    announcement.value = `Group '${label}' placed at ${angleDeg} degrees on belt`;
    pendingGroupModuleIds.value = null;
  }

  function handleGroupCancel() {
    pendingGroupModuleIds.value = null;
  }

  return (
    <div class="belt-editor">
      {/* FR-754: polite live region for screen reader announcements */}
      <div
        class="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="belt-editor-announcer"
      >
        {announcement.value}
      </div>
      <aside class="belt-editor__library">
        <ModuleLibraryPanel
          modules={modules}
          beltWidth={belt.width}
          onGroupSelected={handleGroupSelected}
        />
      </aside>
      <div class="belt-editor__canvas" ref={setDropRef}>
        {dropError.value && (
          <div class="belt-editor__error" role="alert">
            {dropError.value}
          </div>
        )}
        <svg
          class="belt-editor-svg"
          viewBox={`0 0 ${VB} ${VB}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`${belt.name} belt layout`}
          style={{ width: '100%', maxWidth: '400px', aspectRatio: '1 / 1' }}
        >
          {/* Angle scale ring */}
          <circle
            cx={CX}
            cy={CY}
            r={R + 6}
            fill="none"
            stroke="#374151"
            stroke-width="0.3"
            aria-hidden="true"
          />
          {SCALE_TICKS.map((angle) => {
            const isMajor = MAJOR_TICKS.includes(angle);
            const innerR = isMajor ? R + 3 : R + 4;
            const outerR = R + 6;
            const radians = (angle * Math.PI) / 180;
            const x1 = CX + innerR * Math.sin(radians);
            const y1 = CY - innerR * Math.cos(radians);
            const x2 = CX + outerR * Math.sin(radians);
            const y2 = CY - outerR * Math.cos(radians);
            return (
              <line
                key={`tick-${angle}`}
                x1={x1.toFixed(2)}
                y1={y1.toFixed(2)}
                x2={x2.toFixed(2)}
                y2={y2.toFixed(2)}
                stroke={isMajor ? '#9ca3af' : '#4b5563'}
                stroke-width={isMajor ? 0.6 : 0.3}
                aria-hidden="true"
              />
            );
          })}
          {/* Major tick labels */}
          {MAJOR_TICKS.map((angle) => {
            const labelR = R + 9;
            const radians = (angle * Math.PI) / 180;
            const lx = CX + labelR * Math.sin(radians);
            const ly = CY - labelR * Math.cos(radians);
            return (
              <text
                key={`label-${angle}`}
                x={lx.toFixed(2)}
                y={ly.toFixed(2)}
                text-anchor="middle"
                dominant-baseline="central"
                fill="#6b7280"
                font-size="3"
                aria-hidden="true"
              >
                {angle}°
              </text>
            );
          })}

          {/* Belt ellipse (PCB-trace style from BeltLayoutPanel) */}
          <ellipse
            cx={CX}
            cy={CY}
            rx={R}
            ry={R}
            fill="none"
            stroke="#f59e0b"
            stroke-width="2.4"
            stroke-opacity="0.7"
            aria-hidden="true"
          />
          <ellipse
            cx={CX}
            cy={CY}
            rx={R - 4}
            ry={R - 4}
            fill="none"
            stroke="#f59e0b"
            stroke-width="0.8"
            stroke-opacity="0.35"
            aria-hidden="true"
          />

          {/* Buckle at the front (top) */}
          <rect
            x={CX - 4}
            y={CY - R - 2}
            width="8"
            height="4.5"
            rx="0.8"
            fill="#1f2937"
            stroke="#f59e0b"
            stroke-width="0.7"
            aria-hidden="true"
          />
        </svg>

        {/* Slot buttons rendered as an overlay list for ARIA */}
        <div
          class="belt-editor-slots"
          role="group"
          aria-label="Belt slots"
        >
          {belt.slots.map((slot, i) => {
            const pos = angleToXY(slot.angleDeg);
            const name = slotLabel(slot, modules);
            const isGroup = slot.kind === 'group';
            const candidateCount = isGroup ? slot.candidateModuleIds.length : 0;
            const label = isGroup
              ? `${name} at ${slot.angleDeg}° (pick 1 of ${candidateCount})`
              : `${name} at ${slot.angleDeg}°`;
            const isFocused = focusedSlotIndex.value === i;

            return (
              <div
                key={`slot-${i}`}
                class={`belt-slot${isFocused ? ' belt-slot--focused' : ''}${isGroup ? ' belt-slot--group' : ''}`}
                data-slot-index={i}
                data-angle={slot.angleDeg}
                style={{
                  position: 'absolute',
                  left: `${pos.x}%`,
                  top: `${pos.y}%`,
                  transform: 'translate(-50%, -50%)',
                  minWidth: '24px',
                  minHeight: '24px',
                }}
              >
                <button
                  type="button"
                  role="button"
                  class="belt-slot__main"
                  aria-label={label}
                  tabIndex={0}
                  onFocus={() => { focusedSlotIndex.value = i; }}
                  onKeyDown={(e) => handleSlotKeyDown(e as unknown as KeyboardEvent, i)}
                >
                  <svg
                    viewBox="0 0 20 20"
                    width="20"
                    height="20"
                    aria-hidden="true"
                  >
                    <circle
                      cx="10"
                      cy="10"
                      r={SLOT_R * 3}
                      fill={isGroup ? '#8b5cf6' : '#f59e0b'}
                      opacity={isFocused ? 1 : 0.8}
                    />
                  </svg>
                  <span class="belt-slot-label" aria-hidden="true">
                    {name}
                  </span>
                  {isGroup && (
                    <span class="belt-slot__group-badge" aria-hidden="true">
                      pick 1 of {candidateCount}
                    </span>
                  )}
                </button>
                {isFocused && (
                  <div class="belt-slot__actions">
                    <button
                      type="button"
                      class="belt-slot__edit-angle"
                      aria-label={`Edit angle of ${name}`}
                      onClick={() => handleEditAngle(i)}
                    >
                      ∠
                    </button>
                    <button
                      type="button"
                      class="belt-slot__remove"
                      aria-label={`Remove ${name}`}
                      onClick={() => handleRemoveSlot(i)}
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {/* FR-405: Live hardware total */}
      {belt.slots.length > 0 && (
        <div class="belt-editor__hardware-total" aria-label="Hardware total">
          <h4>Hardware Total</h4>
          <HardwareTotalTable rows={computeHardwareTotal()} />
        </div>
      )}
      {pendingDrop.value && (
        <AnglePrompt
          onConfirm={handleAngleConfirm}
          onCancel={handleAngleCancel}
        />
      )}
      {editingSlotIndex.value >= 0 && (
        <AnglePrompt
          initialAngle={belt.slots[editingSlotIndex.value]?.angleDeg ?? 0}
          onConfirm={handleAngleEditConfirm}
          onCancel={handleAngleEditCancel}
        />
      )}
      {pendingGroupModuleIds.value && (
        <GroupPrompt
          candidateNames={pendingGroupModuleIds.value.map(
            (id) => modules.find((m) => m.id === id)?.name ?? 'Unknown'
          )}
          onConfirm={handleGroupConfirm}
          onCancel={handleGroupCancel}
        />
      )}
    </div>
  );
}

/** FR-405: Renders the hardware total table. */
function HardwareTotalTable({ rows }: { rows: HardwareRow[] }) {
  if (rows.length === 0) {
    return <p class="belt-editor__hardware-empty">No hardware needed.</p>;
  }
  const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);
  return (
    <table class="belt-editor__hardware-table">
      <thead>
        <tr>
          <th>Bolt</th>
          <th>Length</th>
          <th>Used</th>
          <th>Unused</th>
          <th>Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.boltSize}-${r.lengthMm}`}>
            <td>{r.boltSize}</td>
            <td>{isNaN(r.lengthMm) ? '?mm' : `${r.lengthMm}mm`}</td>
            <td>{r.used}</td>
            <td>{r.unused}</td>
            <td>{r.total}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={4}>Grand total</td>
          <td>{grandTotal}</td>
        </tr>
      </tfoot>
    </table>
  );
}

export default function BeltEditor(props: BeltEditorProps) {
  return (
    <DndContext>
      <BeltEditorInner {...props} />
    </DndContext>
  );
}
