/**
 * T049 / SC-005 — Full export → import round-trip integration test.
 *
 * Scenario 1: Save 2 Modules + 1 Belt → export all → clear → import → deep-equal.
 * Scenario 2: Export with selective checkboxes → import → only selected restore.
 */
import { describe, it, expect } from 'vitest';
import * as v from 'valibot';
import type { Module, Belt, ExportBundle } from '../../src/lib/editor/types';
import { ExportBundleSchema } from '../../src/lib/editor/schemas';
import {
  buildExportBundle,
  parseImportFile,
  detectConflicts,
  buildImportSelection,
} from '../../src/components/editor/ImportExportDialog';
import { CURRENT_VERSION } from '../../src/lib/migrations/index';

function makeModule(id: string, name: string): Module {
  return {
    id,
    name,
    mount: {
      kind: 'plate' as const,
      slug: 'test-plate',
      name: 'Test Plate',
      grid: '3x2' as const,
      thickness: 5.3 as const,
      beltWidth: 38 as const,
      scadFile: 'scad/test.scad',
      stlFile: 'models/test.stl',
      holes: [
        { name: 'bolt_1_1', x: 0, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_2_1', x: 10, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_3_1', x: 20, y: 0, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_1_2', x: 0, y: 10, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_2_2', x: 10, y: 10, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
        { name: 'bolt_3_2', x: 20, y: 10, z: 0, normal: [0, 0, 1], boltSize: 'M3' },
      ],
      beltMountHoles: [
        { name: 'belt_1', x: 0, y: 0, z: -5, normal: [0, 0, -1], boltSize: 'M3' },
        { name: 'belt_2', x: 20, y: 0, z: -5, normal: [0, 0, -1], boltSize: 'M3' },
      ],
    },
    attachments: [
      {
        attachmentSlug: 'test-attachment',
        originCell: { row: 0, col: 0 },
        rotation: 0 as const,
      },
    ],
  };
}

function makeBelt(slug: string, name: string, moduleIds: string[]): Belt {
  return {
    slug,
    name,
    width: 38 as const,
    slots: moduleIds.map((id) => ({
      kind: 'single' as const,
      moduleId: id,
      angleDeg: 0,
    })),
  };
}

describe('SC-005: full export → import round-trip', () => {
  const mod1 = makeModule('mod-alpha', 'Alpha Module');
  const mod2 = makeModule('mod-beta', 'Beta Module');
  const belt1 = makeBelt('belt-main', 'Main Belt', ['mod-alpha', 'mod-beta']);

  it('export all → serialize → parse → import restores deep-equal data', () => {
    // Step 1: Build export bundle with all entries (2 modules + 1 belt)
    const bundle = buildExportBundle([mod1, mod2], [belt1]);

    // Step 2: Serialize to JSON (simulates file download)
    const json = JSON.stringify(bundle);

    // Step 3: "Clear" — start with empty existing state
    const existingModules: Module[] = [];
    const existingBelts: Belt[] = [];

    // Step 4: Parse the JSON (simulates file upload)
    const parseResult = parseImportFile(json);
    expect(parseResult.success).toBe(true);
    if (!parseResult.success) throw new Error('parse failed');

    // Validate schema
    const schemaResult = v.safeParse(ExportBundleSchema, parseResult.bundle);
    expect(schemaResult.success).toBe(true);

    // Step 5: Detect conflicts (none expected — empty existing state)
    const conflicts = detectConflicts(parseResult.bundle, existingModules, existingBelts);
    expect(conflicts.modules).toHaveLength(2);
    expect(conflicts.belts).toHaveLength(1);
    conflicts.modules.forEach((s) => expect(s.hasConflict).toBe(false));
    conflicts.belts.forEach((s) => expect(s.hasConflict).toBe(false));

    // Step 6: Build import selection (all selected by default)
    const selection = buildImportSelection(conflicts.modules, conflicts.belts);
    expect(selection.modules).toHaveLength(2);
    expect(selection.belts).toHaveLength(1);
    selection.modules.forEach((s) => expect(s.selected).toBe(true));
    selection.belts.forEach((s) => expect(s.selected).toBe(true));

    // Step 7: Assert deep-equal restoration of the original data
    const restoredModules = selection.modules.map((s) => s.module);
    const restoredBelts = selection.belts.map((s) => s.belt);

    expect(restoredModules).toEqual([mod1, mod2]);
    expect(restoredBelts).toEqual([belt1]);
  });

  it('selective export → import restores only selected entries', () => {
    // Export only mod1 (not mod2) and belt1
    const bundle = buildExportBundle([mod1], [belt1]);
    const json = JSON.stringify(bundle);

    const parseResult = parseImportFile(json);
    expect(parseResult.success).toBe(true);
    if (!parseResult.success) throw new Error('parse failed');

    const conflicts = detectConflicts(parseResult.bundle, [], []);
    const selection = buildImportSelection(conflicts.modules, conflicts.belts);

    // Only mod1 was exported, so only mod1 restores
    expect(selection.modules).toHaveLength(1);
    expect(selection.modules[0].module).toEqual(mod1);
    expect(selection.belts).toHaveLength(1);
    expect(selection.belts[0].belt).toEqual(belt1);
  });

  it('selective import checkboxes: deselect entries during import', () => {
    // Export all 2 modules + 1 belt
    const bundle = buildExportBundle([mod1, mod2], [belt1]);
    const json = JSON.stringify(bundle);

    const parseResult = parseImportFile(json);
    expect(parseResult.success).toBe(true);
    if (!parseResult.success) throw new Error('parse failed');

    // Detect conflicts, then simulate user deselecting mod2 and belt1
    const conflicts = detectConflicts(parseResult.bundle, [], []);
    conflicts.modules[1].selected = false; // deselect mod-beta
    conflicts.belts[0].selected = false;   // deselect belt-main

    const selection = buildImportSelection(conflicts.modules, conflicts.belts);

    // Only mod1 should be selected
    const selectedModules = selection.modules.filter((s) => s.selected);
    const selectedBelts = selection.belts.filter((s) => s.selected);

    expect(selectedModules).toHaveLength(1);
    expect(selectedModules[0].module).toEqual(mod1);
    expect(selectedBelts).toHaveLength(0);
  });

  it('round-trip preserves schemaVersion', () => {
    const bundle = buildExportBundle([mod1], [belt1]);
    const json = JSON.stringify(bundle);

    const parseResult = parseImportFile(json);
    expect(parseResult.success).toBe(true);
    if (!parseResult.success) throw new Error('parse failed');

    expect(parseResult.bundle.schemaVersion).toBe(CURRENT_VERSION);
  });

  it('import with conflicts detects existing entries', () => {
    // Export all
    const bundle = buildExportBundle([mod1, mod2], [belt1]);
    const json = JSON.stringify(bundle);

    const parseResult = parseImportFile(json);
    expect(parseResult.success).toBe(true);
    if (!parseResult.success) throw new Error('parse failed');

    // Import into state that already has mod1 and belt1
    const conflicts = detectConflicts(parseResult.bundle, [mod1], [belt1]);

    expect(conflicts.modules[0].hasConflict).toBe(true);  // mod-alpha conflicts
    expect(conflicts.modules[1].hasConflict).toBe(false);  // mod-beta is new
    expect(conflicts.belts[0].hasConflict).toBe(true);     // belt-main conflicts

    // Build selection with replace resolution (default)
    const selection = buildImportSelection(conflicts.modules, conflicts.belts);
    expect(selection.modules[0].conflict).toBe('replace');
    expect(selection.modules[1].conflict).toBeUndefined();
    expect(selection.belts[0].conflict).toBe('replace');
  });
});
