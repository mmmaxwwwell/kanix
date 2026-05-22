import { useSignal } from '@preact/signals';
import { useDroppable, useDndMonitor } from '@dnd-kit/core';
import type { Mount, Attachment, AttachmentPlacement, AttachmentVariant, HoleSpec } from '../../lib/editor/types';
import type { Action } from '../../lib/editor/actions';
import { snap, type SnapResult } from '../../lib/editor/snap';

export interface PlateEditorProps {
  mount: Mount;
  moduleId: string;
  attachments: Attachment[];
  placements: AttachmentPlacement[];
  dispatch: (action: Action) => void;
}

/** Parse grid string like '3x2' into { cols: 3, rows: 2 }. */
function parseGrid(grid: string): { cols: number; rows: number } {
  const [cols, rows] = grid.split('x').map(Number);
  return { cols, rows };
}

/** Find mount hole at a given grid cell (0-indexed). */
function mountHoleAtCell(mount: Mount, row: number, col: number): HoleSpec | undefined {
  const name = `bolt_${col + 1}_${row + 1}`;
  return mount.holes.find((h) => h.name === name);
}

/**
 * Build a preview map from snap result: maps "row-col" keys to alignment status.
 * Green (aligned) for attachment holes that match mount holes,
 * red (unaligned) for those that don't (FR-251, FR-351).
 */
export function buildPreviewMap(
  result: SnapResult,
  mount: Mount,
): Map<string, 'aligned' | 'unaligned'> {
  const map = new Map<string, 'aligned' | 'unaligned'>();

  for (const ha of result.holes) {
    if (ha.aligned && ha.mountHole) {
      const m = ha.mountHole.name.match(/^bolt_(\d+)_(\d+)$/);
      if (m) {
        map.set(`${parseInt(m[2]) - 1}-${parseInt(m[1]) - 1}`, 'aligned');
      }
    } else if (!isNaN(ha.worldX) && !isNaN(ha.worldY)) {
      let nearestKey = '';
      let nearestDist = Infinity;
      for (const mh of mount.holes) {
        const dist = Math.hypot(ha.worldX - mh.x, ha.worldY - mh.y);
        if (dist < nearestDist) {
          nearestDist = dist;
          const nm = mh.name.match(/^bolt_(\d+)_(\d+)$/);
          if (nm) {
            nearestKey = `${parseInt(nm[2]) - 1}-${parseInt(nm[1]) - 1}`;
          }
        }
      }
      if (nearestKey && !map.has(nearestKey)) {
        map.set(nearestKey, 'unaligned');
      }
    }
  }

  return map;
}

/**
 * FR-754: Build an aria-live announcement string for a placement event.
 * Example: "Carabiner clip placed at row 1 column 2, rotated 0°, 4 of 4 bolts aligned, valid"
 */
function buildPlacementAnnouncement(
  attachmentName: string,
  row: number,
  col: number,
  rotation: number,
  snapResult: SnapResult,
): string {
  const aligned = snapResult.holes.filter((h) => h.aligned).length;
  const total = snapResult.holes.length;
  const valid = total > 0 && aligned === total;
  if (valid) {
    return `${attachmentName} placed at row ${row + 1} column ${col + 1}, rotated ${rotation}°, ${aligned} of ${total} bolts aligned, valid`;
  }
  return `Cannot place ${attachmentName}: only ${aligned} of ${total} bolts aligns; try rotating or moving`;
}

/** Cycle rotation: 0 → 90 → 180 → 270 → 0 per FR-353. */
function nextRotation(r: 0 | 90 | 180 | 270): 0 | 90 | 180 | 270 {
  const map: Record<number, 0 | 90 | 180 | 270> = { 0: 90, 90: 180, 180: 270, 270: 0 };
  return map[r];
}

/** Count used (aligned) mount holes for a set of placements. */
function countUsedHoles(
  placements: AttachmentPlacement[],
  attachments: Attachment[],
  mount: Mount,
): { used: number; total: number } {
  const usedNames = new Set<string>();
  for (const p of placements) {
    const att = attachments.find((a) => a.slug === p.attachmentSlug);
    if (!att) continue;
    const variant = p.variantId
      ? (att.variants?.find((v) => v.id === p.variantId) ?? null)
      : null;
    const result = snap(att, variant, mount, p.originCell, p.rotation);
    for (const h of result.holes) {
      if (h.aligned && h.mountHole) {
        usedNames.add(h.mountHole.name);
      }
    }
  }
  return { used: usedNames.size, total: mount.holes.length };
}

function DroppableCell({
  id,
  row,
  col,
  mountHole,
  previewStatus,
  placement,
  placementIndex,
  attachmentName,
  isFocused,
  onFocus,
  onClick,
}: {
  id: string;
  row: number;
  col: number;
  mountHole?: HoleSpec;
  previewStatus?: 'aligned' | 'unaligned';
  placement?: AttachmentPlacement;
  placementIndex?: number;
  attachmentName?: string;
  isFocused: boolean;
  onFocus: (index: number) => void;
  onClick: (index: number) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: { type: 'plate-cell', row, col },
  });

  const hasPlacement = placement !== undefined && placementIndex !== undefined;

  return (
    <div
      ref={setNodeRef}
      role="gridcell"
      aria-label={
        hasPlacement
          ? `Cell ${col + 1}, ${row + 1} — ${attachmentName ?? placement!.attachmentSlug}, rotation ${placement!.rotation}°`
          : `Cell ${col + 1}, ${row + 1}`
      }
      data-row={row}
      data-col={col}
      tabIndex={hasPlacement ? 0 : -1}
      style={{ minWidth: '44px', minHeight: '44px', position: 'relative' }}
      class={[
        'plate-cell',
        isOver ? 'plate-cell--over' : '',
        hasPlacement ? 'plate-cell--placed' : '',
        isFocused ? 'plate-cell--focused' : '',
      ].filter(Boolean).join(' ')}
      onFocus={() => {
        if (hasPlacement) onFocus(placementIndex!);
      }}
      onClick={() => {
        if (hasPlacement) onClick(placementIndex!);
      }}
    >
      {mountHole && (
        <svg
          class="bolt-hole"
          viewBox="0 0 20 20"
          width="20"
          height="20"
          aria-hidden="true"
        >
          <circle cx="10" cy="10" r="6" fill="none" stroke="#666" stroke-width="1.5" />
        </svg>
      )}
      {hasPlacement && (
        <div class="placement-indicator" aria-hidden="true">
          {attachmentName ?? placement!.attachmentSlug}
        </div>
      )}
      {/* FR-755: shape+color distinction — checkmark (green) vs X (red) per WCAG 1.4.1 */}
      {previewStatus && (
        <svg
          class={`alignment-dot alignment-dot--${previewStatus}`}
          viewBox="0 0 20 20"
          width="16"
          height="16"
          aria-hidden="true"
        >
          {previewStatus === 'aligned' ? (
            <path d="M6 10 l3 3 l5 -6" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
          ) : (
            <path d="M6 6 l8 8 M14 6 l-8 8" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round" />
          )}
        </svg>
      )}
    </div>
  );
}

/** Per-placement edit panel with variant dropdown (FR-355). */
function EditPanel({
  placement,
  placementIndex,
  attachment,
  onSwapVariant,
  onClose,
}: {
  placement: AttachmentPlacement;
  placementIndex: number;
  attachment: Attachment | undefined;
  onSwapVariant: (index: number, newVariantId: string | undefined, previousVariantId: string | undefined) => void;
  onClose: () => void;
}) {
  const variants: AttachmentVariant[] = attachment?.variants ?? [];

  return (
    <div class="edit-panel" role="dialog" aria-label={`Edit ${attachment?.name ?? placement.attachmentSlug}`}>
      <div class="edit-panel__header">
        <span>{attachment?.name ?? placement.attachmentSlug}</span>
        <button type="button" onClick={onClose} aria-label="Close edit panel">×</button>
      </div>
      {variants.length > 0 && (
        <div class="edit-panel__variant">
          <label htmlFor={`variant-select-${placementIndex}`}>Variant</label>
          <select
            id={`variant-select-${placementIndex}`}
            value={placement.variantId ?? ''}
            onChange={(e) => {
              const val = (e.target as HTMLSelectElement).value || undefined;
              onSwapVariant(placementIndex, val, placement.variantId);
            }}
          >
            <option value="">Default</option>
            {variants.map((v) => (
              <option key={v.id} value={v.id}>{v.label}</option>
            ))}
          </select>
        </div>
      )}
      <div class="edit-panel__info">
        Rotation: {placement.rotation}°
      </div>
    </div>
  );
}

export default function PlateEditor({
  mount,
  moduleId,
  attachments,
  placements,
  dispatch,
}: PlateEditorProps) {
  const { cols, rows } = parseGrid(mount.grid);
  const preview = useSignal<Map<string, 'aligned' | 'unaligned'> | null>(null);
  const focusedIndex = useSignal<number>(-1);
  const editingIndex = useSignal<number>(-1);
  /** FR-754: polite aria-live announcements for placement/rotation/validation events. */
  const announcement = useSignal<string>('');

  function findAttachment(slug: string): Attachment | undefined {
    return attachments.find((a) => a.slug === slug);
  }

  /** Map of "row-col" → { placement, index } for placed attachments. */
  function buildPlacementMap(): Map<string, { placement: AttachmentPlacement; index: number }> {
    const map = new Map<string, { placement: AttachmentPlacement; index: number }>();
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const key = `${p.originCell.row}-${p.originCell.col}`;
      map.set(key, { placement: p, index: i });
    }
    return map;
  }

  const placementMap = buildPlacementMap();

  // Hardware count (FR-356)
  const { used, total } = countUsedHoles(placements, attachments, mount);

  function handleKeyDown(e: KeyboardEvent) {
    if (focusedIndex.value < 0 || focusedIndex.value >= placements.length) return;
    const placement = placements[focusedIndex.value];

    if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      const newRot = nextRotation(placement.rotation);
      dispatch({
        type: 'rotateAttachment',
        moduleId,
        index: focusedIndex.value,
        previousRotation: placement.rotation,
        newRotation: newRot,
      });
      // FR-754: announce rotation
      const att = findAttachment(placement.attachmentSlug);
      const name = att?.name ?? placement.attachmentSlug;
      const variant = placement.variantId
        ? (att?.variants?.find((v) => v.id === placement.variantId) ?? null)
        : null;
      const result = snap(att ?? { slug: placement.attachmentSlug, name, category: 'other' as const, holes: [] } as unknown as Attachment, variant, mount, placement.originCell, newRot);
      const aligned = result.holes.filter((h) => h.aligned).length;
      const totalHoles = result.holes.length;
      announcement.value = `${name} rotated to ${newRot}°, ${aligned} of ${totalHoles} bolts aligned`;
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const att = findAttachment(placement.attachmentSlug);
      const name = att?.name ?? placement.attachmentSlug;
      dispatch({
        type: 'removeAttachment',
        moduleId,
        index: focusedIndex.value,
        placement,
      });
      focusedIndex.value = -1;
      editingIndex.value = -1;
      // FR-754: announce removal
      announcement.value = `${name} removed from row ${placement.originCell.row + 1} column ${placement.originCell.col + 1}`;
    }
  }

  function handleSwapVariant(index: number, newVariantId: string | undefined, previousVariantId: string | undefined) {
    dispatch({
      type: 'swapVariant',
      moduleId,
      index,
      previousVariantId,
      newVariantId,
    });
  }

  useDndMonitor({
    onDragOver(event) {
      const cellData = event.over?.data?.current;
      if (!cellData || cellData.type !== 'plate-cell') {
        preview.value = null;
        return;
      }

      const activeData = event.active.data.current;
      if (!activeData?.attachmentSlug) {
        preview.value = null;
        return;
      }

      const att = findAttachment(activeData.attachmentSlug as string);
      if (!att) {
        preview.value = null;
        return;
      }

      const variant = activeData.variantId
        ? (att.variants?.find((v) => v.id === activeData.variantId) ?? null)
        : null;

      const result = snap(
        att,
        variant,
        mount,
        { row: cellData.row as number, col: cellData.col as number },
        0,
      );
      preview.value = buildPreviewMap(result, mount);
    },

    onDragEnd(event) {
      preview.value = null;

      const cellData = event.over?.data?.current;
      if (!cellData || cellData.type !== 'plate-cell') return;

      const activeData = event.active.data.current;
      if (!activeData?.attachmentSlug) return;

      const slug = activeData.attachmentSlug as string;
      const varId = activeData.variantId as string | undefined;
      const originCell = { row: cellData.row as number, col: cellData.col as number };

      dispatch({
        type: 'placeAttachment',
        moduleId,
        placement: {
          attachmentSlug: slug,
          variantId: varId,
          originCell,
          rotation: 0,
        },
      });

      // FR-754: announce placement with validation result
      const att = findAttachment(slug);
      if (att) {
        const variant = varId
          ? (att.variants?.find((v) => v.id === varId) ?? null)
          : null;
        const result = snap(att, variant, mount, originCell, 0);
        announcement.value = buildPlacementAnnouncement(
          att.name, originCell.row, originCell.col, 0, result,
        );
      }
    },

    onDragCancel() {
      preview.value = null;
    },
  });

  const editingPlacement = editingIndex.value >= 0 && editingIndex.value < placements.length
    ? placements[editingIndex.value]
    : null;

  return (
    <div onKeyDown={handleKeyDown}>
      {/* FR-754: polite live region for screen reader announcements */}
      <div
        class="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="plate-editor-announcer"
      >
        {announcement.value}
      </div>
      <div
        role="grid"
        aria-label={`${mount.name} plate grid`}
        class="plate-editor"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, minmax(44px, 1fr))`,
        }}
      >
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} role="row" style={{ display: 'contents' }}>
            {Array.from({ length: cols }, (_, c) => {
              const hole = mountHoleAtCell(mount, r, c);
              const key = `${r}-${c}`;
              const entry = placementMap.get(key);
              const att = entry ? findAttachment(entry.placement.attachmentSlug) : undefined;
              return (
                <DroppableCell
                  key={key}
                  id={`plate-cell-${r}-${c}`}
                  row={r}
                  col={c}
                  mountHole={hole}
                  previewStatus={preview.value?.get(key)}
                  placement={entry?.placement}
                  placementIndex={entry?.index}
                  attachmentName={att?.name}
                  isFocused={entry !== undefined && entry.index === focusedIndex.value}
                  onFocus={(idx) => { focusedIndex.value = idx; }}
                  onClick={(idx) => { editingIndex.value = editingIndex.value === idx ? -1 : idx; }}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div class="hardware-count" aria-live="polite">
        Bolts: {used} used / {total} total
      </div>
      {editingPlacement && (
        <EditPanel
          placement={editingPlacement}
          placementIndex={editingIndex.value}
          attachment={findAttachment(editingPlacement.attachmentSlug)}
          onSwapVariant={handleSwapVariant}
          onClose={() => { editingIndex.value = -1; }}
        />
      )}
    </div>
  );
}
