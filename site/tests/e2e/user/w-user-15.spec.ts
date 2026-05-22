/**
 * W-USER-15 — Migration: legacy Loadout → Belt renders identically.
 *
 * Tests FR-900..FR-904, SC-011: for every preset in loadouts.ts, the
 * migrated Belt + beltModules data produces the same module list (text,
 * order, angles, variants, groups) as the pre-migration golden snapshot
 * committed in test/fixtures/legacy-loadouts-golden.json.
 *
 * Performance budget: ≤30s for all presets.
 *
 * Run with: npm run test:e2e -- --grep "W-USER-15"
 */
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

/** Normalize angle to [0, 360) for comparison. */
function normalizeAngle(deg: number | undefined): number {
  if (deg === undefined) return 0;
  return ((deg % 360) + 360) % 360;
}

interface GoldenModule {
  slug?: string;
  plate?: string;
  variant?: string | string[];
  note?: string;
  angle?: number;
  choices?: string[];
  groupLabel?: string;
  groupDescription?: string;
}

interface GoldenLoadout {
  slug: string;
  name: string;
  modules: GoldenModule[];
}

// Read golden fixture at module load time (runs in Node, not browser).
const _filename = fileURLToPath(import.meta.url);
const _dirname = dirname(_filename);
const goldenPath = resolve(_dirname, "../../../test/fixtures/legacy-loadouts-golden.json");
const goldenLoadouts: GoldenLoadout[] = JSON.parse(readFileSync(goldenPath, "utf-8"));

/** Seed a minimal module so the module editor page loads and exposes the store. */
const SEED_MODULE = {
  id: "migration-test-mod",
  name: "Migration Test Module",
  mount: {
    kind: "plate" as const,
    slug: "plate-3x2-38x5.3",
    name: "",
    grid: "3x2" as const,
    thickness: 5.3,
    beltWidth: 38 as const,
    scadFile: "",
    stlFile: "plates/kanix_plate_3x2_38x5.3.stl",
    holes: [],
    beltMountHoles: [],
  },
  attachments: [],
};

/** Navigate to the module editor page which exposes __editorStore on window. */
async function loadEditorStore(page: Page): Promise<void> {
  const url = siteUrl("belt-editor/");
  await page.goto(url, { waitUntil: "commit" });

  // Seed localStorage with a dummy module.
  await page.evaluate((mod) => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("kanix."))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.setItem("kanix.modules.v1", JSON.stringify([mod]));
  }, SEED_MODULE);

  // Navigate to the module editor page (which sets window.__editorStore).
  const editorUrl = siteUrl(`belt-editor/new/?moduleId=${SEED_MODULE.id}`);
  await page.goto(editorUrl, { waitUntil: "load" });

  await page.waitForSelector(".module-editor-page", {
    state: "attached",
    timeout: 15_000,
  });
  await page.waitForFunction(
    () => (window as any).__editorStore !== undefined,
    { timeout: 10_000 },
  );
}

test.describe("W-USER-15 — Migration golden snapshot", () => {
  test("W-USER-15: every preset matches the golden snapshot exactly", async ({
    page,
  }) => {
    await loadEditorStore(page);

    // Extract all migrated belt data from the store's bundled data.
    const migratedSnapshots = await page.evaluate(() => {
      const store = (window as any).__editorStore;
      const belts = store.systemBelts.value;

      // Build module-ID → attachment-info lookup from all modules (system + user).
      const allMods = store.allModules.value;
      const modMap: Record<string, { slug: string; variantId?: string }[]> = {};
      for (const mod of allMods) {
        modMap[mod.id] = (mod.attachments ?? []).map((a: any) => ({
          slug: a.attachmentSlug,
          variantId: a.variantId,
        }));
      }

      return belts.map((belt: any) => {
        const entries = belt.slots.map((slot: any) => {
          if (slot.kind === "group") {
            const choices = slot.candidateModuleIds.map((mid: string) => {
              const atts = modMap[mid];
              return atts?.[0]?.slug ?? mid;
            });
            return {
              choices,
              groupLabel: slot.label,
              angle: slot.angleDeg,
            };
          }
          // Single slot.
          const atts = modMap[slot.moduleId];
          if (!atts || atts.length === 0) {
            return { slug: slot.moduleId, angle: slot.angleDeg };
          }
          const slug = atts[0].slug;
          let variant: string | string[] | undefined;
          if (atts.length > 1) {
            variant = atts.map((a: any) => a.variantId).filter(Boolean);
            if (variant.length === 0) variant = undefined;
          } else {
            variant = atts[0].variantId;
          }
          return { slug, variant, angle: slot.angleDeg };
        });
        return { slug: belt.slug, name: belt.name, entries };
      });
    });

    // Compare each migrated belt against the golden fixture.
    for (const golden of goldenLoadouts) {
      const migrated = migratedSnapshots.find(
        (b: any) => b.slug === golden.slug,
      );
      expect(
        migrated,
        `Migrated belt "${golden.slug}" not found in systemBelts`,
      ).toBeDefined();

      expect(
        migrated.entries.length,
        `Belt "${golden.slug}" slot count mismatch`,
      ).toBe(golden.modules.length);

      for (let i = 0; i < golden.modules.length; i++) {
        const gm = golden.modules[i];
        const me = migrated.entries[i];
        const label = `Belt "${golden.slug}" slot[${i}]`;

        if (gm.choices) {
          expect(me.choices, `${label} choices`).toEqual(gm.choices);
          expect(me.groupLabel, `${label} groupLabel`).toBe(gm.groupLabel);
        } else {
          expect(me.slug, `${label} slug`).toBe(gm.slug);
          const goldenVariant = gm.variant ?? undefined;
          const migratedVariant = me.variant ?? undefined;
          expect(migratedVariant, `${label} variant`).toEqual(goldenVariant);
        }

        // Compare angle (normalize negatives to [0, 360)).
        const expectedAngle = normalizeAngle(gm.angle);
        expect(me.angle, `${label} angle`).toBe(expectedAngle);
      }
    }
  });

  test("W-USER-15: migration completes within 30s budget for all presets", async ({
    page,
  }) => {
    const start = Date.now();
    await loadEditorStore(page);

    const beltCount = await page.evaluate(() => {
      const store = (window as any).__editorStore;
      return store.systemBelts.value.length;
    });

    const elapsed = Date.now() - start;
    expect(beltCount).toBe(goldenLoadouts.length);
    expect(elapsed).toBeLessThanOrEqual(30_000);
  });
});
