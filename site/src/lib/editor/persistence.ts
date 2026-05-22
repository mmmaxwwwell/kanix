/**
 * KV<T> — a typed key-value wrapper around browser localStorage.
 *
 * Implements FR-500, FR-501, FR-505:
 * - FR-500: Modules persisted under `kanix.modules.v1`
 * - FR-501: Belts persisted under `kanix.belts.v1`
 * - FR-505: Write failures (quota exceeded, storage disabled) reported as StorageError
 *
 * Produces IC-002: localStorage key format `kanix.modules.v<N>`, `kanix.belts.v<N>`.
 */

/** Typed error for localStorage failures. */
export class StorageError extends Error {
  override readonly name = 'StorageError';

  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
  }
}

export interface KVOptions {
  /**
   * When true, all writes are silently skipped (no error thrown).
   * Useful for demo/preview mode where persistence is unwanted.
   */
  safeMode?: boolean;
}

/**
 * A typed key-value store backed by localStorage.
 *
 * - `read()` returns `null` (+ logs a warning) on corrupted/unparseable JSON.
 * - `write()` throws `StorageError` on quota exceeded or storage disabled.
 * - When `safeMode` is enabled, `write()` and `remove()` become no-ops.
 */
export class KV<T> {
  private readonly key: string;
  private readonly safeMode: boolean;

  constructor(key: string, options?: KVOptions) {
    this.key = key;
    this.safeMode = options?.safeMode ?? false;
  }

  /**
   * Read the stored value. Returns `null` if:
   * - The key doesn't exist
   * - The stored JSON is corrupted/unparseable
   * - localStorage is inaccessible
   *
   * Corrupted data logs a warning but never throws.
   */
  read(): T | null {
    try {
      const raw = localStorage.getItem(this.key);
      if (raw === null) return null;
      return JSON.parse(raw) as T;
    } catch (err) {
      console.warn(
        `[persistence] Failed to read key "${this.key}":`,
        err,
      );
      return null;
    }
  }

  /**
   * Write a value to localStorage.
   *
   * @throws {StorageError} if localStorage is disabled or quota is exceeded.
   * In safeMode, writes are silently skipped (no error).
   */
  write(value: T): void {
    if (this.safeMode) return;

    try {
      const serialized = JSON.stringify(value);
      localStorage.setItem(this.key, serialized);
    } catch (err) {
      throw new StorageError(
        `Failed to write key "${this.key}": ${err instanceof Error ? err.message : String(err)}`,
        err,
      );
    }
  }

  /**
   * Remove the key from localStorage.
   * In safeMode, this is a no-op.
   */
  remove(): void {
    if (this.safeMode) return;

    try {
      localStorage.removeItem(this.key);
    } catch (err) {
      throw new StorageError(
        `Failed to remove key "${this.key}": ${err instanceof Error ? err.message : String(err)}`,
        err,
      );
    }
  }

  /** Check whether the key exists in localStorage. */
  exists(): boolean {
    try {
      return localStorage.getItem(this.key) !== null;
    } catch {
      return false;
    }
  }
}

/** Canonical localStorage keys per IC-002. */
export const STORAGE_KEYS = {
  modules: 'kanix.modules.v1',
  belts: 'kanix.belts.v1',
} as const;
