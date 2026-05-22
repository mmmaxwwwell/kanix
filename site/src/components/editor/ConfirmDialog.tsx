/**
 * ConfirmDialog — reusable confirmation prompt for destructive operations (FR-803).
 *
 * Renders a native <dialog> element with a message, confirm, and cancel buttons.
 * None of the destructive operations that use this dialog push to the undo stack.
 */
import { useRef, useEffect } from 'preact/hooks';

export interface ConfirmDialogProps {
  /** Whether the dialog is open. */
  open: boolean;
  /** Title shown at the top of the dialog. */
  title: string;
  /** Descriptive message explaining the destructive action. */
  message: string;
  /** Label for the confirm button. Default: "Confirm". */
  confirmLabel?: string;
  /** Label for the cancel button. Default: "Cancel". */
  cancelLabel?: string;
  /** Called when the user confirms the action. */
  onConfirm: () => void;
  /** Called when the user cancels (or dismisses) the dialog. */
  onCancel: () => void;
}

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      class="confirm-dialog"
      aria-label={title}
      onClose={onCancel}
    >
      <div class="confirm-dialog__content">
        <h3 class="confirm-dialog__title">{title}</h3>
        <p class="confirm-dialog__message">{message}</p>
        <div class="confirm-dialog__actions">
          <button
            type="button"
            class="confirm-dialog__btn confirm-dialog__btn--cancel"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            class="confirm-dialog__btn confirm-dialog__btn--confirm"
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
