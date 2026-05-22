import { useSignal } from '@preact/signals';
import { useDroppable, useDndMonitor } from '@dnd-kit/core';
import type { Mount, Attachment, AttachmentPlacement, HoleSpec } from '../../lib/editor/types';
import type { PlaceAttachmentAction } from '../../lib/editor/actions';
import { snap, type SnapResult } from '../../lib/editor/snap';

export interface PlateEditorProps {
  mount: Mount;
  moduleId: string;
  attachments: Attachment[];
  placements: AttachmentPlacement[];
  dispatch: (action: PlaceAttachmentAction) => void;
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

function DroppableCell({
  id,
  row,
  col,
  mountHole,
  previewStatus,
}: {
  id: string;
  row: number;
  col: number;
  mountHole?: HoleSpec;
  previewStatus?: 'aligned' | 'unaligned';
}) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: { type: 'plate-cell', row, col },
  });

  return (
    <div
      ref={setNodeRef}
      role="gridcell"
      aria-label={`Cell ${col + 1}, ${row + 1}`}
      data-row={row}
      data-col={col}
      style={{ minWidth: '44px', minHeight: '44px', position: 'relative' }}
      class={`plate-cell${isOver ? ' plate-cell--over' : ''}`}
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
      {previewStatus && (
        <svg
          class={`alignment-dot alignment-dot--${previewStatus}`}
          viewBox="0 0 20 20"
          width="16"
          height="16"
          aria-hidden="true"
        >
          {previewStatus === 'aligned' ? (
            <circle cx="10" cy="10" r="5" fill="#22c55e" />
          ) : (
            <circle cx="10" cy="10" r="5" fill="none" stroke="#ef4444" stroke-width="1.5" />
          )}
        </svg>
      )}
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

  function findAttachment(slug: string): Attachment | undefined {
    return attachments.find((a) => a.slug === slug);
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

      dispatch({
        type: 'placeAttachment',
        moduleId,
        placement: {
          attachmentSlug: activeData.attachmentSlug as string,
          variantId: activeData.variantId as string | undefined,
          originCell: { row: cellData.row as number, col: cellData.col as number },
          rotation: 0,
        },
      });
    },

    onDragCancel() {
      preview.value = null;
    },
  });

  return (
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
            return (
              <DroppableCell
                key={key}
                id={`plate-cell-${r}-${c}`}
                row={r}
                col={c}
                mountHole={hole}
                previewStatus={preview.value?.get(key)}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
