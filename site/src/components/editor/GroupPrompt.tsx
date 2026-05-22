import { useSignal } from '@preact/signals';

export interface GroupPromptProps {
  candidateNames: string[];
  onConfirm: (label: string, angleDeg: number) => void;
  onCancel: () => void;
}

/** Snap angles for visual quick-select buttons. */
const SNAP_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

export default function GroupPrompt({
  candidateNames,
  onConfirm,
  onCancel,
}: GroupPromptProps) {
  const label = useSignal('');
  const angle = useSignal(0);

  function handleSubmit(e: Event) {
    e.preventDefault();
    const trimmed = label.value.trim();
    if (!trimmed) return;
    const clamped = ((angle.value % 360) + 360) % 360;
    onConfirm(trimmed, clamped);
  }

  return (
    <div
      class="group-prompt-overlay"
      role="dialog"
      aria-label="Create group slot"
      aria-modal="true"
    >
      <form class="group-prompt" onSubmit={handleSubmit}>
        <h3>Group as Alternatives</h3>
        <p class="group-prompt__description">
          {candidateNames.length} modules will share this slot. The user picks one at view time.
        </p>
        <ul class="group-prompt__candidates">
          {candidateNames.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
        <div class="group-prompt__input-row">
          <label for="group-label-input">Group label</label>
          <input
            id="group-label-input"
            type="text"
            value={label.value}
            onInput={(e) => {
              label.value = (e.target as HTMLInputElement).value;
            }}
            placeholder="e.g. E-Collar Holster"
            autoFocus
            required
          />
        </div>
        <div class="group-prompt__input-row">
          <label for="group-angle-input">Angle (0–359°)</label>
          <input
            id="group-angle-input"
            type="number"
            min="0"
            max="359"
            step="1"
            value={angle.value}
            onInput={(e) => {
              angle.value = Number((e.target as HTMLInputElement).value);
            }}
          />
          <span aria-hidden="true">°</span>
        </div>
        <div class="group-prompt__snaps" role="group" aria-label="Quick angle selection">
          {SNAP_ANGLES.map((a) => (
            <button
              key={a}
              type="button"
              class={`group-prompt__snap${angle.value === a ? ' group-prompt__snap--active' : ''}`}
              onClick={() => {
                angle.value = a;
              }}
            >
              {a}°
            </button>
          ))}
        </div>
        <div class="group-prompt__actions">
          <button type="submit" class="group-prompt__confirm">
            Create Group
          </button>
          <button type="button" class="group-prompt__cancel" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
