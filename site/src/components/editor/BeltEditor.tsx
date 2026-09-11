import { useSignal } from '@preact/signals';
import { useEffect, useRef, useCallback } from 'preact/hooks';
import { DndContext, useDroppable, useDndMonitor } from '@dnd-kit/core';
import type { Belt, Slot, Module, HoleSpec } from '../../lib/editor/types';
import type { Action } from '../../lib/editor/actions';
import { hardwareList, type HardwareRow } from '../../lib/editor/hardware-list';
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

/** One row inside a bubble cluster. */
interface ClusterRow {
  slotIndex: number;
  moduleId?: string;
  name: string;
  isGroup: boolean;
  candidateCount: number;
}

/** A cluster of slots that share a mount at the same angle. */
interface Cluster {
  key: string;
  angle: number;
  side: 'left' | 'right';
  rows: ClusterRow[];
}

/**
 * Aggregate slots into clusters keyed by `mount:<slug>:<angle>` (or
 * `group:<label>:<angle>`) so multiple modules sharing a mount at the same
 * angle collapse into one on-belt bubble — mirrors BeltLayoutPanel.astro's
 * clusterKey rule.
 */
function clusterSlots(slots: Slot[], modules: Module[]): Cluster[] {
  const map = new Map<string, Cluster>();
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const angle = slot.angleDeg;
    let key: string;
    let name: string;
    let isGroup = false;
    let candidateCount = 0;
    let moduleId: string | undefined;
    if (slot.kind === 'group') {
      key = `group:${slot.label}:${angle}`;
      name = slot.label;
      isGroup = true;
      candidateCount = slot.candidateModuleIds.length;
    } else {
      const mod = modules.find((m) => m.id === slot.moduleId);
      const mountSlug = mod?.mount?.slug ?? slot.moduleId;
      key = `mount:${mountSlug}:${angle}`;
      name = mod?.name ?? 'Unknown Module';
      moduleId = slot.moduleId;
    }
    // sideForAngle: sin >= 0 means right half (angles 0-180); else left.
    const side: 'left' | 'right' =
      Math.sin((angle * Math.PI) / 180) >= 0 ? 'right' : 'left';
    const row: ClusterRow = { slotIndex: i, moduleId, name, isGroup, candidateCount };
    const existing = map.get(key);
    if (existing) {
      existing.rows.push(row);
    } else {
      map.set(key, { key, angle, side, rows: [row] });
    }
  }
  return Array.from(map.values());
}

/**
 * Assign each side's clusters a vertical slot (0..n-1) based on their angle
 * projection, so bubbles don't overlap. Uses cos(angle) as the y-signal —
 * angles near 0° cluster near the top, angles near 180° near the bottom.
 */
function assignBubblePositions(clusters: Cluster[]): Map<string, { row: number; total: number }> {
  const result = new Map<string, { row: number; total: number }>();
  for (const side of ['left', 'right'] as const) {
    const inSide = clusters.filter((c) => c.side === side);
    inSide.sort((a, b) => Math.cos((b.angle * Math.PI) / 180) - Math.cos((a.angle * Math.PI) / 180));
    for (let i = 0; i < inSide.length; i++) {
      result.set(inSide[i].key, { row: i, total: inSide.length });
    }
  }
  return result;
}

/** SVG viewport bounds for bubble anchor points (percent of canvas). The
 * left anchor sits at 22% and the right at 78%: bubbles occupy a ~21%-wide
 * side zone that leaves the ~56%-wide belt-ring column centred between
 * them. Traces terminate at these anchors. */
const BUBBLE_LEFT_X = 22;
const BUBBLE_RIGHT_X = 78;
const BUBBLE_TOP = 10;
const BUBBLE_BOTTOM = 90;

/**
 * Compute where a cluster's bubble sits in SVG-percent space. Bubbles stack
 * vertically on their side, evenly distributed. Also serves as the trace's
 * terminal point.
 */
function bubbleSvgPos(
  cluster: Cluster,
  positions: Map<string, { row: number; total: number }>,
): { x: number; y: number } {
  const pos = positions.get(cluster.key);
  const total = pos?.total ?? 1;
  const row = pos?.row ?? 0;
  const step = total > 1 ? (BUBBLE_BOTTOM - BUBBLE_TOP) / (total - 1) : 0;
  const y = total > 1 ? BUBBLE_TOP + row * step : (BUBBLE_TOP + BUBBLE_BOTTOM) / 2;
  const x = cluster.side === 'left' ? BUBBLE_LEFT_X : BUBBLE_RIGHT_X;
  return { x, y };
}

/**
 * Check whether a module's mount is compatible with the belt (FR-150, FR-151, FR-153).
 *
 * Belt height is now parametric (arbitrary mm), but mounts still only exist for
 * the two bundled sizes (38, 52). A custom-height belt matches only mounts of
 * exactly the same height — no near-match tolerance yet.
 */
function isModuleCompatible(mod: Module, beltWidth: number): boolean {
  // Mountless modules (e.g. the heel-lead) can't be dropped on a plated slot.
  if (!mod.mount) return false;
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
  /**
   * Live preview angle for a pending placement: while pendingDrop is set,
   * a pointer-move listener updates this to the belt angle closest to the
   * cursor. Rendered as a follow-mouse dot with a numeric readout.
   */
  const previewAngle = useSignal<number | null>(null);
  /** Whether the "Add module" modal is open. */
  const showAddModuleModal = useSignal(false);
  /** Search filter for the add-module modal. */
  const moduleSearch = useSignal('');

  const angularOrder = sortedSlotIndices(belt.slots);
  const clusters = clusterSlots(belt.slots, modules);
  const bubblePositions = assignBubblePositions(clusters);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const { setNodeRef: setDropRefRaw } = useDroppable({
    id: 'belt-canvas',
    data: { type: 'belt-canvas' },
  });
  // Merge the dnd-kit ref with our own so we can query the canvas rect
  // during follow-mouse placement.
  const setDropRef = useCallback(
    (el: HTMLDivElement | null) => {
      canvasRef.current = el;
      setDropRefRaw(el);
    },
    [setDropRefRaw],
  );

  /**
   * Compute the belt angle (0° = front/top, +CW) closest to a client-space
   * pointer, using the canvas element's current bounding rect as the belt
   * center reference.
   */
  function pointerToAngle(clientX: number, clientY: number): number | null {
    const el = canvasRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    // atan2 with our convention: 0° at top, +CW. We invert y so +y points up
    // (screen y grows downward).
    const rad = Math.atan2(dx, -dy);
    let deg = (rad * 180) / Math.PI;
    if (deg < 0) deg += 360;
    // Round to whole degrees so the readout doesn't jitter.
    return Math.round(deg);
  }

  // While a drop is pending, follow the pointer and update the preview angle.
  useEffect(() => {
    if (pendingDrop.value === null) {
      previewAngle.value = null;
      return;
    }
    function onMove(e: PointerEvent) {
      const angle = pointerToAngle(e.clientX, e.clientY);
      if (angle != null) previewAngle.value = angle;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        pendingDrop.value = null;
      }
    }
    document.addEventListener('pointermove', onMove);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('keydown', onKey);
    };
  }, [pendingDrop.value]);

  /** Commit a pending placement at the current previewAngle. */
  function commitPendingPlacement() {
    if (!pendingDrop.value || previewAngle.value == null) return;
    const angleDeg = previewAngle.value;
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
    previewAngle.value = null;
    announcement.value = `Module '${name}' placed at ${angleDeg} degrees on belt`;
  }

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

  /** Jump to the module editor for a single slot's module (pencil icon). */
  function handleEditModule(moduleId: string) {
    const base = import.meta.env.BASE_URL;
    window.location.href = `${base}belt-editor/new/?moduleId=${encodeURIComponent(moduleId)}`;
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
        dropError.value = mod.mount
          ? `Cannot place "${mod.name}": mount requires ${mod.mount.beltWidth}mm belt, but this belt is ${belt.width}mm`
          : `Cannot place "${mod.name}": no mount defined for this module`;
        return;
      }

      // Enter follow-mouse placement mode — the canvas will now track the
      // pointer and show a preview dot on the belt ring. A click on the
      // canvas commits the placement at the current previewAngle. This
      // supersedes the old AnglePrompt-on-drop flow (kept for keyboard
      // angle editing via handleEditAngle).
      pendingDrop.value = { moduleId };
    },

    onDragCancel() {
      dropError.value = null;
    },
  });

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
      <div
        class="belt-editor__canvas"
        ref={setDropRef}
        onClick={pendingDrop.value ? commitPendingPlacement : undefined}
        data-placement-active={pendingDrop.value ? 'true' : undefined}
      >
        <button
          type="button"
          class="belt-editor__add-fab"
          aria-label="Add module to belt"
          title="Add module"
          onClick={() => { showAddModuleModal.value = true; }}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span class="belt-editor__add-fab-label">Add module</span>
        </button>
        {dropError.value && (
          <div class="belt-editor__error" role="alert">
            {dropError.value}
          </div>
        )}
        {pendingDrop.value && previewAngle.value != null && (
          <div class="belt-editor__placement-hint" role="status" aria-live="polite">
            Click the belt to place at <strong>{previewAngle.value}°</strong> · Esc to cancel
          </div>
        )}
        <svg
          class="belt-editor-svg"
          viewBox={`0 0 ${VB} ${VB}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`${belt.name} belt layout`}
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
          {/* Follow-mouse placement preview dot. Snaps to the belt ring at
              the angle closest to the cursor while a drop is pending. */}
          {pendingDrop.value && previewAngle.value != null && (() => {
            const pos = angleToXY(previewAngle.value);
            return (
              <g aria-hidden="true">
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={SLOT_R + 1.2}
                  fill="none"
                  stroke="#f59e0b"
                  stroke-width="0.8"
                  stroke-dasharray="1.2 1"
                >
                  <animate
                    attributeName="r"
                    values={`${SLOT_R + 0.6};${SLOT_R + 2};${SLOT_R + 0.6}`}
                    dur="1.4s"
                    repeatCount="indefinite"
                  />
                </circle>
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={SLOT_R}
                  fill="#f59e0b"
                  opacity="0.85"
                />
              </g>
            );
          })()}
        </svg>

        {/* PCB-style traces from ring dots to their cluster bubbles.
            Drawn as SVG polylines under the ring so the ring paints over
            the exit point cleanly. */}
        <svg
          class="belt-editor-traces"
          viewBox={`0 0 ${VB} ${VB}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {clusters.map((cluster) => {
            const pos = angleToXY(cluster.angle);
            const bubblePos = bubbleSvgPos(cluster, bubblePositions);
            // Perpendicular outward direction (unit vector).
            const nx = Math.sin((cluster.angle * Math.PI) / 180);
            const ny = -Math.cos((cluster.angle * Math.PI) / 180);
            const EXIT_LEN = 5;
            const exit = { x: pos.x + nx * EXIT_LEN, y: pos.y + ny * EXIT_LEN };
            // Elbow: keep exit's y, then a 45° diagonal until aligned with
            // the bubble y, then horizontal to the bubble edge.
            const dxSign = cluster.side === 'right' ? 1 : -1;
            const dyToBubble = bubblePos.y - exit.y;
            const diagLen = Math.abs(dyToBubble);
            const elbowX = exit.x + dxSign * diagLen;
            const elbowY = bubblePos.y;
            const points =
              `${pos.x},${pos.y} ` +
              `${exit.x.toFixed(2)},${exit.y.toFixed(2)} ` +
              `${elbowX.toFixed(2)},${elbowY.toFixed(2)} ` +
              `${bubblePos.x.toFixed(2)},${bubblePos.y.toFixed(2)}`;
            return (
              <polyline
                key={`trace-${cluster.key}`}
                class="belt-editor-trace"
                points={points}
                fill="none"
                stroke="#f59e0b"
                stroke-width="0.7"
                stroke-linejoin="round"
                stroke-linecap="round"
                stroke-opacity="0.75"
              />
            );
          })}
        </svg>

        {/* Ring dots — one per cluster, focusable for keyboard nav. Each
            represents all rows in the cluster; ARIA label enumerates them. */}
        <div class="belt-editor-slots" role="group" aria-label="Belt slots">
          {clusters.map((cluster) => {
            const pos = angleToXY(cluster.angle);
            const isFocused = cluster.rows.some((r) => r.slotIndex === focusedSlotIndex.value);
            const anyGroup = cluster.rows.some((r) => r.isGroup);
            const label = cluster.rows.map((r) => r.name).join(', ') + ` at ${cluster.angle}°`;
            return (
              <div
                key={`ring-dot-${cluster.key}`}
                class={`belt-ring-dot${isFocused ? ' belt-ring-dot--focused' : ''}${anyGroup ? ' belt-ring-dot--group' : ''}`}
                data-slot-index={cluster.rows[0].slotIndex}
                data-angle={cluster.angle}
                style={{
                  position: 'absolute',
                  left: `${pos.x}%`,
                  top: `${pos.y}%`,
                  transform: 'translate(-50%, -50%)',
                }}
              >
                <button
                  type="button"
                  class="belt-ring-dot__hit"
                  aria-label={label}
                  tabIndex={0}
                  onFocus={() => { focusedSlotIndex.value = cluster.rows[0].slotIndex; }}
                  onKeyDown={(e) =>
                    handleSlotKeyDown(e as unknown as KeyboardEvent, cluster.rows[0].slotIndex)
                  }
                >
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                    <circle
                      cx="10"
                      cy="10"
                      r="7"
                      fill={anyGroup ? '#8b5cf6' : '#f59e0b'}
                      opacity={isFocused ? 1 : 0.85}
                    />
                    {/* Video-game pulse ring. */}
                    <circle cx="10" cy="10" r="7" fill="none" stroke={anyGroup ? '#8b5cf6' : '#f59e0b'} stroke-width="1" opacity="0.6">
                      <animate attributeName="r" values="7;10;7" dur="1.8s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.6;0;0.6" dur="1.8s" repeatCount="indefinite" />
                    </circle>
                  </svg>
                </button>
              </div>
            );
          })}
        </div>

        {/* Cluster bubbles — HTML overlay positioned via percent within the
            canvas. Each bubble lists its rows; focused row exposes pencil,
            angle-edit, and remove actions. */}
        <div class="belt-editor__bubbles" role="group" aria-label="Belt modules">
          {clusters.map((cluster) => {
            const pos = bubbleSvgPos(cluster, bubblePositions);
            return (
              <div
                key={`bubble-${cluster.key}`}
                class={`belt-editor-cluster belt-editor-cluster--${cluster.side}`}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              >
                <div class="belt-editor-cluster__angle" aria-hidden="true">{cluster.angle}°</div>
                <ul class="belt-editor-cluster__rows">
                  {cluster.rows.map((row) => {
                    const isFocused = focusedSlotIndex.value === row.slotIndex;
                    return (
                      <li
                        key={`bubble-row-${row.slotIndex}`}
                        class={`belt-editor-cluster__row${isFocused ? ' belt-editor-cluster__row--focused' : ''}${row.isGroup ? ' belt-editor-cluster__row--group' : ''}`}
                      >
                        <button
                          type="button"
                          class="belt-editor-cluster__row-main"
                          aria-label={
                            row.isGroup
                              ? `${row.name} (pick 1 of ${row.candidateCount})`
                              : row.name
                          }
                          onFocus={() => { focusedSlotIndex.value = row.slotIndex; }}
                          onClick={() => { focusedSlotIndex.value = row.slotIndex; }}
                          onKeyDown={(e) => handleSlotKeyDown(e as unknown as KeyboardEvent, row.slotIndex)}
                        >
                          <span class="belt-editor-cluster__row-name">{row.name}</span>
                          {row.isGroup && (
                            <span class="belt-editor-cluster__row-badge">1 of {row.candidateCount}</span>
                          )}
                        </button>
                        {isFocused && (
                          <div class="belt-editor-cluster__actions">
                            {row.moduleId && (
                              <button
                                type="button"
                                class="belt-slot__edit-module"
                                aria-label={`Edit module ${row.name}`}
                                title="Edit module"
                                onClick={() => handleEditModule(row.moduleId!)}
                              >
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                  <path d="M12 20h9" />
                                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
                                </svg>
                              </button>
                            )}
                            <button
                              type="button"
                              class="belt-slot__edit-angle"
                              aria-label={`Edit angle of ${row.name}`}
                              onClick={() => handleEditAngle(row.slotIndex)}
                            >
                              ∠
                            </button>
                            <button
                              type="button"
                              class="belt-slot__remove"
                              aria-label={`Remove ${row.name}`}
                              onClick={() => handleRemoveSlot(row.slotIndex)}
                            >
                              ×
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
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
      {/* AnglePrompt-for-drop replaced by follow-mouse placement: while
          pendingDrop is set the canvas onClick commits at previewAngle. */}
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
      {showAddModuleModal.value && (
        <div
          class="belt-editor__modal-backdrop"
          role="presentation"
          onClick={() => { showAddModuleModal.value = false; }}
        >
          <div
            role="dialog"
            aria-label="Add module"
            class="belt-editor__modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="belt-editor__modal-header">
              <h3>Add module</h3>
              <button
                type="button"
                class="belt-editor__modal-close"
                aria-label="Close"
                onClick={() => { showAddModuleModal.value = false; }}
              >
                ×
              </button>
            </div>
            <input
              type="search"
              class="belt-editor__modal-search"
              placeholder="Search modules…"
              value={moduleSearch.value}
              onInput={(e) => { moduleSearch.value = (e.target as HTMLInputElement).value; }}
            />
            <div class="belt-editor__modal-grid">
              {modules
                .filter((m) => m.mount && m.mount.beltWidth === belt.width)
                .filter((m) => !moduleSearch.value ||
                  m.name.toLowerCase().includes(moduleSearch.value.toLowerCase()))
                .map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    class="belt-editor__modal-card"
                    onClick={() => {
                      showAddModuleModal.value = false;
                      pendingDrop.value = { moduleId: m.id };
                    }}
                  >
                    <span class="belt-editor__modal-card-name">{m.name}</span>
                    <span class="belt-editor__modal-card-meta">
                      {m.mount ? `${m.mount.kind === 'plate' ? 'Plate' : 'Clip'} ${m.mount.grid}` : ''}
                    </span>
                    <span class="belt-editor__modal-card-hint">
                      Then click the belt to place &rarr;
                    </span>
                  </button>
                ))}
              {modules.filter((m) => m.mount && m.mount.beltWidth === belt.width).length === 0 && (
                <p class="belt-editor__modal-empty">
                  No modules compatible with this {belt.width}mm belt. Head to
                  Edit Modules to design one first.
                </p>
              )}
            </div>
          </div>
        </div>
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
