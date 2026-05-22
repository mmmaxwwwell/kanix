/**
 * useUrlHydration — decodes ?config= from the current URL on page load.
 *
 * FR-603: If ?config= is present and parses, returns the decoded ExportBundle
 * for the editor to display (with a prompt to save — NOT auto-saving).
 * FR-604: If decoding fails, returns an error state so the UI can show
 * a "this share link is corrupted" banner with a "Clear" action.
 */
import { useState, useEffect } from 'preact/hooks';
import type { ExportBundle } from '../editor/types';
import { decode } from './decode';
import { EncodingError } from './encode';

export type UrlHydrationState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; bundle: ExportBundle }
  | { status: 'error'; message: string };

/**
 * Read the ?config= param from the current URL, decode it, and return
 * the hydration state. Runs once on mount.
 */
export function useUrlHydration(): {
  state: UrlHydrationState;
  clearConfigParam: () => void;
} {
  const [state, setState] = useState<UrlHydrationState>({ status: 'idle' });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    const configParam = params.get('config');
    if (!configParam) return;

    setState({ status: 'loading' });

    decode(configParam)
      .then((bundle) => {
        setState({ status: 'success', bundle });
      })
      .catch((err) => {
        const message =
          err instanceof EncodingError
            ? err.message
            : 'Failed to decode share link.';
        setState({ status: 'error', message });
      });
  }, []);

  function clearConfigParam() {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.delete('config');
    window.history.replaceState(null, '', url.toString());
    setState({ status: 'idle' });
  }

  return { state, clearConfigParam };
}
