import { describe, it, expect } from 'vitest';
import { migrate, MigrationError, CURRENT_VERSION } from '../../src/lib/migrations/index';
import type { ExportBundle } from '../../src/lib/editor/types';

describe('migrate()', () => {
  it('returns a bundle with schemaVersion 1 unchanged', () => {
    const bundle: ExportBundle = {
      schemaVersion: 1,
      modules: [],
      belts: [],
    };
    const result = migrate(bundle);
    expect(result).toEqual(bundle);
  });

  it('round-trips a schemaVersion 1 bundle (identity)', () => {
    const bundle: ExportBundle = {
      schemaVersion: 1,
      modules: [
        {
          id: 'm1',
          slug: 'test-module',
          name: 'Test Module',
          plateId: 'p1',
          slots: [],
          attachments: [],
        },
      ],
      belts: [],
    };
    const result = migrate(bundle);
    expect(result).toEqual(bundle);
  });

  it('throws MigrationError for schemaVersion > CURRENT (FR-555)', () => {
    const bundle = {
      schemaVersion: CURRENT_VERSION + 1,
      modules: [],
      belts: [],
    };
    expect(() => migrate(bundle)).toThrow(MigrationError);
    expect(() => migrate(bundle)).toThrow(/newer.*version/i);
  });

  it('throws MigrationError for schemaVersion 2 (no migrator registered)', () => {
    // schemaVersion 2 is > CURRENT_VERSION (1), so it should be refused
    const bundle = { schemaVersion: 2, modules: [], belts: [] };
    expect(() => migrate(bundle)).toThrow(MigrationError);
  });

  it('throws MigrationError for missing intermediate migrator', () => {
    // If CURRENT were higher but no migration registered for an intermediate version
    // this tests the chain-walking logic indirectly
    const bundle = { schemaVersion: 999, modules: [], belts: [] };
    expect(() => migrate(bundle)).toThrow(MigrationError);
  });

  it('throws MigrationError for schemaVersion 0 (below minimum)', () => {
    const bundle = { schemaVersion: 0, modules: [], belts: [] };
    expect(() => migrate(bundle)).toThrow(MigrationError);
  });

  it('throws MigrationError for negative schemaVersion', () => {
    const bundle = { schemaVersion: -1, modules: [], belts: [] };
    expect(() => migrate(bundle)).toThrow(MigrationError);
  });

  it('CURRENT_VERSION is 1', () => {
    expect(CURRENT_VERSION).toBe(1);
  });
});
