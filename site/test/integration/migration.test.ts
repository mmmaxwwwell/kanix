import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { belts, beltModules } from '../../src/data/loadouts';
import type { Belt, Module, SingleSlot, GroupSlot } from '../../src/lib/editor/types';

const __dirname = dirname(fileURLToPath(import.meta.url));

interface LegacyModule {
  slug?: string;
  plate?: string;
  variant?: string | string[];
  note?: string;
  angle?: number;
  choices?: string[];
  groupLabel?: string;
  groupDescription?: string;
}

interface LegacyLoadout {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  belt: '1.5"' | '2"';
  beltNote: string;
  beltProduct?: { name: string; url: string; costCents?: number };
  modules: LegacyModule[];
}

/** Normalize an angle to [0, 360) — same logic as the migrator. */
function normalizeAngle(angle: number): number {
  let a = angle % 360;
  if (a < 0) a += 360;
  return a;
}

const goldenPath = resolve(__dirname, '..', 'fixtures', 'legacy-loadouts-golden.json');
const legacyLoadouts: LegacyLoadout[] = JSON.parse(readFileSync(goldenPath, 'utf-8'));

describe('Loadout → Belt migration', () => {
  it('produces one Belt per legacy Loadout', () => {
    expect(belts.length).toBe(legacyLoadouts.length);
  });

  for (const legacy of legacyLoadouts) {
    describe(`loadout "${legacy.slug}"`, () => {
      const belt = belts.find(b => b.slug === legacy.slug);

      it('has a corresponding Belt', () => {
        expect(belt).toBeDefined();
      });

      if (!belt) return;

      it('preserves name', () => {
        expect(belt.name).toBe(legacy.name);
      });

      it('preserves tagline', () => {
        expect(belt.tagline).toBe(legacy.tagline);
      });

      it('preserves description', () => {
        expect(belt.description).toBe(legacy.description);
      });

      it('maps belt width correctly (1.5" → 38, 2" → 52)', () => {
        const expectedWidth = legacy.belt === '2"' ? 52 : 38;
        expect(belt.width).toBe(expectedWidth);
      });

      it('preserves belt product info', () => {
        if (legacy.beltProduct) {
          expect(belt.beltProducts).toBeDefined();
          expect(belt.beltProducts!.length).toBeGreaterThanOrEqual(1);
          expect(belt.beltProducts![0].name).toBe(legacy.beltProduct.name);
          expect(belt.beltProducts![0].url).toBe(legacy.beltProduct.url);
        }
      });

      // Count expected slots: one per legacy module entry (regular entries
      // get a SingleSlot, group entries get a GroupSlot).
      it('has the correct number of slots', () => {
        expect(belt.slots.length).toBe(legacy.modules.length);
      });

      // Walk each legacy module entry and verify its migrated slot + module(s).
      let moduleIndex = 0;
      for (let i = 0; i < legacy.modules.length; i++) {
        const entry = legacy.modules[i];
        const expectedAngle = entry.angle !== undefined ? normalizeAngle(entry.angle) : 0;

        if (entry.choices && entry.choices.length > 0) {
          // --- Group entry ---
          describe(`group slot [${i}] "${entry.groupLabel}"`, () => {
            const slot = belt.slots[i];

            it('is a GroupSlot', () => {
              expect(slot.kind).toBe('group');
            });

            it('has correct angle', () => {
              expect(slot.angleDeg).toBe(expectedAngle);
            });

            const groupSlot = slot as GroupSlot;

            it('has correct label', () => {
              expect(groupSlot.label).toBe(entry.groupLabel);
            });

            it('preserves groupDescription if present', () => {
              if (entry.groupDescription) {
                expect(groupSlot.groupDescription).toBe(entry.groupDescription);
              }
            });

            it('has one candidate module per choice', () => {
              expect(groupSlot.candidateModuleIds.length).toBe(entry.choices!.length);
            });

            it('each candidate module has correct attachment slug', () => {
              for (let c = 0; c < entry.choices!.length; c++) {
                const modId = groupSlot.candidateModuleIds[c];
                const mod = beltModules.find(m => m.id === modId);
                expect(mod).toBeDefined();
                expect(mod!.attachments[0].attachmentSlug).toBe(entry.choices![c]);
              }
            });
          });

          // Group entries consume one moduleIndex per choice
          moduleIndex += entry.choices.length;
        } else {
          // --- Regular entry ---
          describe(`single slot [${i}] "${entry.slug}"`, () => {
            const slot = belt.slots[i];

            it('is a SingleSlot', () => {
              expect(slot.kind).toBe('single');
            });

            it('has correct angle', () => {
              expect(slot.angleDeg).toBe(expectedAngle);
            });

            const singleSlot = slot as SingleSlot;
            const mod = beltModules.find(m => m.id === singleSlot.moduleId);

            it('references a valid module', () => {
              expect(mod).toBeDefined();
            });

            if (!mod) return;

            it('module has correct attachment slug', () => {
              expect(mod.attachments[0].attachmentSlug).toBe(entry.slug);
            });

            it('module has correct mount from plate STL', () => {
              if (entry.plate) {
                expect(mod.mount).not.toBeNull();
                expect(mod.mount.stlFile).toBe(entry.plate);
              } else {
                // noModel entries with no plate → mount is null
                // (migrator uses `null as any`)
                expect(mod.mount).toBeNull();
              }
            });

            it('module has correct variant(s)', () => {
              const variants = Array.isArray(entry.variant)
                ? entry.variant
                : entry.variant ? [entry.variant] : [undefined];

              expect(mod.attachments.length).toBe(variants.length);

              for (let v = 0; v < variants.length; v++) {
                if (variants[v] !== undefined) {
                  expect(mod.attachments[v].variantId).toBe(variants[v]);
                }
              }
            });
          });

          moduleIndex++;
        }
      }
    });
  }

  it('total beltModules count matches sum of all legacy module entries', () => {
    let expectedCount = 0;
    for (const legacy of legacyLoadouts) {
      for (const entry of legacy.modules) {
        if (entry.choices && entry.choices.length > 0) {
          expectedCount += entry.choices.length;
        } else {
          expectedCount += 1;
        }
      }
    }
    expect(beltModules.length).toBe(expectedCount);
  });

  it('all module IDs follow mod-<beltSlug>-<index> pattern', () => {
    for (const mod of beltModules) {
      expect(mod.id).toMatch(/^mod-[\w-]+-\d+$/);
    }
  });

  it('every slot references a module that exists in beltModules', () => {
    const moduleIds = new Set(beltModules.map(m => m.id));
    for (const belt of belts) {
      for (const slot of belt.slots) {
        if (slot.kind === 'single') {
          expect(moduleIds.has(slot.moduleId)).toBe(true);
        } else {
          for (const id of slot.candidateModuleIds) {
            expect(moduleIds.has(id)).toBe(true);
          }
        }
      }
    }
  });

  it('all slot angles are in [0, 360)', () => {
    for (const belt of belts) {
      for (const slot of belt.slots) {
        expect(slot.angleDeg).toBeGreaterThanOrEqual(0);
        expect(slot.angleDeg).toBeLessThan(360);
      }
    }
  });
});
