import { useSignal } from '@preact/signals';

export interface AnglePromptProps {
  onConfirm: (angleDeg: number) => void;
  onCancel: () => void;
  initialAngle?: number;
}

/** Snap angles for visual quick-select buttons. */
const SNAP_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

export default function AnglePrompt({
  onConfirm,
  onCancel,
  initialAngle = 0,
}: AnglePromptProps) {
  const angle = useSignal(initialAngle);

  function handleSubmit(e: Event) {
    e.preventDefault();
    const clamped = ((angle.value % 360) + 360) % 360;
    onConfirm(clamped);
  }

  return (
    <div
      class="angle-prompt-overlay"
      role="dialog"
      aria-label="Set slot angle"
      aria-modal="true"
    >
      <form class="angle-prompt" onSubmit={handleSubmit}>
        <h3>Place Module at Angle</h3>
        <div class="angle-prompt__input-row">
          <label for="angle-input">Angle (0–359°)</label>
          <input
            id="angle-input"
            type="number"
            min="0"
            max="359"
            step="1"
            value={angle.value}
            onInput={(e) => {
              angle.value = Number((e.target as HTMLInputElement).value);
            }}
            autoFocus
          />
          <span aria-hidden="true">°</span>
        </div>
        <div class="angle-prompt__snaps" role="group" aria-label="Quick angle selection">
          {SNAP_ANGLES.map((a) => (
            <button
              key={a}
              type="button"
              class={`angle-prompt__snap${angle.value === a ? ' angle-prompt__snap--active' : ''}`}
              onClick={() => {
                angle.value = a;
              }}
            >
              {a}°
            </button>
          ))}
        </div>
        <div class="angle-prompt__actions">
          <button type="submit" class="angle-prompt__confirm">
            Place
          </button>
          <button type="button" class="angle-prompt__cancel" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
