/**
 * SharedConfigBanner — shows when a ?config= share link is loaded.
 *
 * FR-603: Prompts user to save the shared config to localStorage.
 * FR-604: Shows corruption banner with "Clear" action if decoding fails.
 */

export interface SharedConfigBannerSuccessProps {
  kind: 'success';
  beltName: string;
  moduleCount: number;
  onSave: () => void;
  onDiscard: () => void;
}

export interface SharedConfigBannerErrorProps {
  kind: 'error';
  message: string;
  onClear: () => void;
}

export type SharedConfigBannerProps =
  | SharedConfigBannerSuccessProps
  | SharedConfigBannerErrorProps;

export default function SharedConfigBanner(props: SharedConfigBannerProps) {
  if (props.kind === 'error') {
    return (
      <div
        class="shared-config-banner shared-config-banner--error"
        role="alert"
        data-testid="shared-config-banner-error"
      >
        <p class="shared-config-banner__message">
          This share link is corrupted and cannot be loaded.
        </p>
        <p class="shared-config-banner__detail">{props.message}</p>
        <div class="shared-config-banner__actions">
          <button
            type="button"
            class="shared-config-banner__btn shared-config-banner__btn--clear"
            onClick={props.onClear}
            data-testid="shared-config-clear-btn"
          >
            Clear
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      class="shared-config-banner shared-config-banner--success"
      role="status"
      data-testid="shared-config-banner-success"
    >
      <p class="shared-config-banner__message">
        Shared configuration loaded: <strong>{props.beltName}</strong> with{' '}
        {props.moduleCount} module{props.moduleCount !== 1 ? 's' : ''}.
      </p>
      <div class="shared-config-banner__actions">
        <button
          type="button"
          class="shared-config-banner__btn shared-config-banner__btn--save"
          onClick={props.onSave}
          data-testid="shared-config-save-btn"
        >
          Save to Library
        </button>
        <button
          type="button"
          class="shared-config-banner__btn shared-config-banner__btn--discard"
          onClick={props.onDiscard}
          data-testid="shared-config-discard-btn"
        >
          Discard
        </button>
      </div>
    </div>
  );
}
