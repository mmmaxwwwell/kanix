import type { ExportBundle } from '../editor/types';

/** Current schema version. Bump when adding a new migration. */
export const CURRENT_VERSION = 1;

/**
 * Registry of migrations keyed by the version they migrate FROM.
 * A migration at key N transforms a bundle from version N to N+1.
 * Currently empty — version 1 is the initial version, no migrations needed.
 */
const MIGRATIONS: Record<number, (bundle: unknown) => unknown> = {};

/** Thrown when a bundle cannot be migrated to the current version. */
export class MigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MigrationError';
  }
}

/**
 * Migrate an ExportBundle to the current schema version.
 *
 * - If `bundle.schemaVersion === CURRENT_VERSION`, returns it as-is.
 * - If `bundle.schemaVersion > CURRENT_VERSION`, throws (FR-555: newer version).
 * - Otherwise walks the migration chain from `schemaVersion` to `CURRENT_VERSION`,
 *   throwing if any intermediate migrator is missing.
 */
export function migrate(bundle: unknown): ExportBundle {
  const b = bundle as { schemaVersion?: number };

  if (typeof b.schemaVersion !== 'number' || b.schemaVersion < 1) {
    throw new MigrationError(
      `Invalid schemaVersion: ${String(b.schemaVersion)}. Must be a positive integer.`,
    );
  }

  if (b.schemaVersion > CURRENT_VERSION) {
    throw new MigrationError(
      `Bundle has schemaVersion ${b.schemaVersion} but this client only supports up to ${CURRENT_VERSION}. A newer site version is required.`,
    );
  }

  if (b.schemaVersion === CURRENT_VERSION) {
    return bundle as ExportBundle;
  }

  // Walk the migration chain from bundle's version to CURRENT_VERSION
  let current: unknown = bundle;
  for (let v = b.schemaVersion; v < CURRENT_VERSION; v++) {
    const migrator = MIGRATIONS[v];
    if (!migrator) {
      throw new MigrationError(
        `No migrator registered for schemaVersion ${v}. Cannot migrate to version ${v + 1}.`,
      );
    }
    current = migrator(current);
  }

  return current as ExportBundle;
}
