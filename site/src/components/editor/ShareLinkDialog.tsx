/**
 * ShareLinkDialog — generates a shareable URL for the current Belt config
 * per FR-600..FR-605.
 *
 * Encodes the current Belt + referenced Modules as an ExportBundle via
 * encode.ts. Displays the URL for copying. 8KB cap (FR-602) disables the
 * button with a tooltip. Warning text per FR-605.
 */
import { useState, useRef, useEffect, useCallback } from 'preact/hooks';
import type { Module, Belt, ExportBundle } from '../../lib/editor/types';
import { encode, EncodingError } from '../../lib/share/encode';
import { CURRENT_VERSION } from '../../lib/migrations/index';

export interface ShareLinkDialogProps {
  /** Whether the dialog is open. */
  open: boolean;
  /** The Belt to share. */
  belt: Belt;
  /** All Modules referenced by the Belt's slots. */
  modules: Module[];
  /** Called when the user closes the dialog. */
  onClose: () => void;
}

/**
 * Build the ExportBundle for a single Belt and its referenced Modules.
 * Exported for testing.
 */
export function buildShareBundle(belt: Belt, modules: Module[]): ExportBundle {
  return {
    schemaVersion: CURRENT_VERSION,
    modules,
    belts: [belt],
  };
}

/**
 * Build the share URL from an encoded payload.
 * Uses `?config=<encoded>` on the `/belt-editor/` path per FR-600.
 * Exported for testing.
 */
export function buildShareUrl(encoded: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/belt-editor/?config=${encoded}`;
}

/**
 * Try to encode a bundle; returns the encoded string or null if it exceeds
 * the 8KB cap. Sets error state for unexpected failures.
 * Exported for testing.
 */
export async function tryEncode(
  bundle: ExportBundle,
): Promise<{ encoded: string | null; oversized: boolean; error: string | null }> {
  try {
    const encoded = await encode(bundle);
    return { encoded, oversized: false, error: null };
  } catch (err) {
    if (err instanceof EncodingError && err.message.includes('limit')) {
      return { encoded: null, oversized: true, error: null };
    }
    return {
      encoded: null,
      oversized: false,
      error: err instanceof Error ? err.message : 'Unknown encoding error.',
    };
  }
}

export default function ShareLinkDialog({
  open,
  belt,
  modules,
  onClose,
}: ShareLinkDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [oversized, setOversized] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [encoding, setEncoding] = useState(false);

  // Encode the bundle when the dialog opens
  useEffect(() => {
    if (!open) return;

    setShareUrl(null);
    setOversized(false);
    setError(null);
    setCopied(false);
    setEncoding(true);

    const bundle = buildShareBundle(belt, modules);
    tryEncode(bundle).then((result) => {
      setEncoding(false);
      if (result.encoded) {
        setShareUrl(buildShareUrl(result.encoded));
      }
      setOversized(result.oversized);
      setError(result.error);
    });
  }, [open, belt, modules]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleCopy = useCallback(async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: select the input text
      urlInputRef.current?.select();
    }
  }, [shareUrl]);

  return (
    <dialog
      ref={dialogRef}
      class="share-link-dialog"
      aria-label="Share Link"
      onClose={onClose}
    >
      <div class="share-link-dialog__content">
        <h3 class="share-link-dialog__title">Share Link</h3>

        {/* FR-605: warning text */}
        <p class="share-link-dialog__warning" role="note">
          Anyone with this link can see your loadout.
        </p>

        {encoding && (
          <p class="share-link-dialog__status">Generating share link…</p>
        )}

        {error && (
          <p class="share-link-dialog__error" role="alert">{error}</p>
        )}

        {oversized && (
          <div class="share-link-dialog__oversized">
            <p role="alert">
              This configuration is too large to share via URL (exceeds 8KB limit).
              Use file export instead.
            </p>
          </div>
        )}

        {shareUrl && (
          <div class="share-link-dialog__url-container">
            <input
              ref={urlInputRef}
              type="text"
              class="share-link-dialog__url-input"
              value={shareUrl}
              readOnly
              aria-label="Share URL"
              onClick={() => urlInputRef.current?.select()}
            />
            <button
              type="button"
              class="share-link-dialog__btn share-link-dialog__btn--copy"
              onClick={handleCopy}
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        )}

        <div class="share-link-dialog__actions">
          <button
            type="button"
            class="share-link-dialog__btn share-link-dialog__btn--close"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}
