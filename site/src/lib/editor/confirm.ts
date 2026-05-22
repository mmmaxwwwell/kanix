/**
 * Confirmation helper for destructive editor operations (FR-803).
 *
 * Destructive operations (Reset to Original, Save, Import, Delete,
 * Clear localStorage) require explicit user confirmation and do NOT
 * push to the undo stack.
 */
import { signal, type Signal, type ReadonlySignal } from '@preact/signals';

export type DestructiveOp = 'reset' | 'save' | 'import' | 'delete' | 'clearAll';

export interface ConfirmRequest {
  /** Which destructive operation is being confirmed. */
  op: DestructiveOp;
  /** Human-readable title for the dialog. */
  title: string;
  /** Human-readable description. */
  message: string;
  /** Callback to execute if the user confirms. */
  execute: () => void;
}

export interface ConfirmState {
  /** The pending confirmation request, or null if no dialog is open. */
  readonly pending: ReadonlySignal<ConfirmRequest | null>;
  /** Request confirmation for a destructive operation. */
  requestConfirm: (request: ConfirmRequest) => void;
  /** User confirmed — execute the action and close the dialog. */
  confirm: () => void;
  /** User cancelled — close the dialog without executing. */
  cancel: () => void;
}

/**
 * Create a confirmation state manager.
 *
 * Usage:
 *   const confirmState = createConfirmState();
 *   // To trigger a confirmation dialog:
 *   confirmState.requestConfirm({ op: 'reset', title: '...', message: '...', execute: () => store.resetPreset(slug) });
 *   // The UI reads confirmState.pending to show/hide the dialog.
 *   // User clicks confirm → confirmState.confirm()
 *   // User clicks cancel  → confirmState.cancel()
 */
export function createConfirmState(): ConfirmState {
  const pending: Signal<ConfirmRequest | null> = signal(null);

  return {
    pending,
    requestConfirm(request: ConfirmRequest) {
      pending.value = request;
    },
    confirm() {
      const req = pending.value;
      if (req) {
        req.execute();
        pending.value = null;
      }
    },
    cancel() {
      pending.value = null;
    },
  };
}
