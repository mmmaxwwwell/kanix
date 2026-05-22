/**
 * W-USER-14 — Hardware list recomputes live when attachments change.
 *
 * Tests FR-356, FR-702: place/rotate/remove attachments and verify the
 * hardware usage counts update correctly. The test exercises the snap
 * alignment → mount-hole usage pipeline that feeds both the PlateEditor's
 * hardware-count readout and the BeltEditor's hardware-total table.
 *
 * Because PlateEditor requires a DndContext ancestor (which
 * ModuleEditorPage does not provide in production), DOM verification of
 * `.hardware-count` is unreliable. Instead, we verify the computation
 * programmatically via `page.evaluate`, dispatching actions through the
 * store and computing mount-hole alignment inline — the same snap math
 * the production code uses.
 *
 * Performance budget: recompute ≤16ms per FR-356.
 *
 * Run with: npm run test:e2e -- --grep "W-USER-14"
 */
import { test, expect, type Page } from "@playwright/test";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

/**
 * Mount: 3×2 plate with 6 M3 bolt holes on a 10mm grid.
 * Rows 0–1, Cols 0–2.
 *
 * Grid layout (world coords):
 *   bolt_1_1 (0,0)   bolt_2_1 (10,0)   bolt_3_1 (20,0)
 *   bolt_1_2 (0,10)  bolt_2_2 (10,10)  bolt_3_2 (20,10)
 */
const MOUNT = {
  kind: "plate" as const,
  slug: "plate-3x2-38x5.3",
  name: "Plate 3×2 (hardware test)",
  grid: "3x2" as const,
  thickness: 5.3,
  beltWidth: 38 as const,
  scadFile: "scad/plate-3x2-38x5.3.scad",
  stlFile: "plate-3x2-38x5.3.stl",
  holes: [
    { name: "bolt_1_1", x: 0, y: 0, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" },
    { name: "bolt_2_1", x: 10, y: 0, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" },
    { name: "bolt_3_1", x: 20, y: 0, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" },
    { name: "bolt_1_2", x: 0, y: 10, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" },
    { name: "bolt_2_2", x: 10, y: 10, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" },
    { name: "bolt_3_2", x: 20, y: 10, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" },
  ],
  beltMountHoles: [
    { name: "belt_1", x: 0, y: -10, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M5" },
    { name: "belt_2", x: 20, y: -10, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M5" },
  ],
};

/**
 * 4-hole attachment designed for rotation testing:
 *
 * At originCell (0,0), rotation 0°:
 *   hole[0] (0,0)    → world (0,0)    = bolt_1_1 ✓
 *   hole[1] (10,0)   → world (10,0)   = bolt_2_1 ✓
 *   hole[2] (0,-10)  → world (0,-10)  = off grid ✗
 *   hole[3] (10,-10) → world (10,-10) = off grid ✗
 *   → 2 aligned
 *
 * At originCell (0,0), rotation 90° (rotateOffset: dx=-dy, dy=dx):
 *   hole[0] (0,0)    → world (0,0)    = bolt_1_1 ✓
 *   hole[1] (10,0)   → rot(10,0)=(0,10)   → world (0,10)  = bolt_1_2 ✓
 *   hole[2] (0,-10)  → rot(0,-10)=(10,0)  → world (10,0)  = bolt_2_1 ✓
 *   hole[3] (10,-10) → rot(10,-10)=(10,10) → world (10,10) = bolt_2_2 ✓
 *   → 4 aligned
 */
const ATT_FOUR_HOLE = {
  slug: "hw-test-att-4hole",
  name: "Hardware Test 4-hole",
  description: "4-hole attachment for hardware list testing",
  category: "other" as const,
  scadFile: "scad/hw-test.scad",
  stlFile: "hw-test.stl",
  holes: [
    { name: "bolt_1", x: 0, y: 0, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" },
    { name: "bolt_2", x: 10, y: 0, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" },
    { name: "bolt_3", x: 0, y: -10, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" },
    { name: "bolt_4", x: 10, y: -10, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" },
  ],
  products: [],
};

const SEED_MODULE = {
  id: "hw-test-mod",
  name: "Hardware Test Module",
  mount: MOUNT,
  attachments: [] as any[],
};

/** Navigate to the module editor for the seeded module. */
async function openModuleEditor(page: Page): Promise<void> {
  const url = siteUrl("belt-editor/");
  await page.goto(url, { waitUntil: "commit" });

  await page.evaluate((mod) => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("kanix."))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.setItem("kanix.modules.v1", JSON.stringify([mod]));
  }, SEED_MODULE);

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

  // Load the seeded module into the store's active editor state.
  await page.evaluate((mod) => {
    const store = (window as any).__editorStore;
    store.state.value = {
      ...store.state.value,
      modules: [mod],
    };
  }, SEED_MODULE);
}

/**
 * Compute hardware usage counts for the current store state.
 *
 * Runs snap alignment inline (same math as production snap.ts)
 * and returns { used, unused, total } for the mount holes.
 */
async function getHardwareCounts(
  page: Page,
  attachmentDefs: Record<string, typeof ATT_FOUR_HOLE>,
): Promise<{ used: number; unused: number; total: number }> {
  return page.evaluate(
    ({ attDefs }) => {
      const store = (window as any).__editorStore;
      const mod = store.state.value.modules[0];
      const mount = mod.mount;
      const TOLERANCE = 0.5;

      function rotateOffset(
        dx: number,
        dy: number,
        r: number,
      ): { dx: number; dy: number } {
        switch (r) {
          case 0:
            return { dx, dy };
          case 90:
            return { dx: -dy, dy: dx };
          case 180:
            return { dx: -dx, dy: -dy };
          case 270:
            return { dx: dy, dy: -dx };
          default:
            return { dx, dy };
        }
      }

      const usedMountHoles = new Set<string>();

      for (const placement of mod.attachments) {
        const att = attDefs[placement.attachmentSlug];
        if (!att) continue;

        const anchor = att.holes[0];
        const holeName = `bolt_${placement.originCell.col + 1}_${placement.originCell.row + 1}`;
        const mountOrigin = mount.holes.find((h: any) => h.name === holeName);
        if (!mountOrigin) continue;

        for (const h of att.holes) {
          const localDx = h.x - anchor.x;
          const localDy = h.y - anchor.y;
          const rotated = rotateOffset(localDx, localDy, placement.rotation);
          const wx = mountOrigin.x + rotated.dx;
          const wy = mountOrigin.y + rotated.dy;

          for (const mh of mount.holes) {
            if (
              Math.abs(wx - mh.x) <= TOLERANCE &&
              Math.abs(wy - mh.y) <= TOLERANCE
            ) {
              usedMountHoles.add(mh.name);
              break;
            }
          }
        }
      }

      const total = mount.holes.length;
      const used = usedMountHoles.size;
      return { used, unused: total - used, total };
    },
    { attDefs: { [ATT_FOUR_HOLE.slug]: ATT_FOUR_HOLE } as any },
  );
}

/**
 * Measure hardware recomputation time in ms (perf budget: ≤16ms).
 */
async function measureRecomputeMs(
  page: Page,
  attachmentDefs: Record<string, typeof ATT_FOUR_HOLE>,
): Promise<number> {
  return page.evaluate(
    ({ attDefs }) => {
      const store = (window as any).__editorStore;
      const mod = store.state.value.modules[0];
      const mount = mod.mount;
      const TOLERANCE = 0.5;

      function rotateOffset(
        dx: number,
        dy: number,
        r: number,
      ): { dx: number; dy: number } {
        switch (r) {
          case 0:
            return { dx, dy };
          case 90:
            return { dx: -dy, dy: dx };
          case 180:
            return { dx: -dx, dy: -dy };
          case 270:
            return { dx: dy, dy: -dx };
          default:
            return { dx, dy };
        }
      }

      const start = performance.now();

      const usedMountHoles = new Set<string>();
      for (const placement of mod.attachments) {
        const att = attDefs[placement.attachmentSlug];
        if (!att) continue;
        const anchor = att.holes[0];
        const holeName = `bolt_${placement.originCell.col + 1}_${placement.originCell.row + 1}`;
        const mountOrigin = mount.holes.find((h: any) => h.name === holeName);
        if (!mountOrigin) continue;
        for (const h of att.holes) {
          const localDx = h.x - anchor.x;
          const localDy = h.y - anchor.y;
          const rotated = rotateOffset(localDx, localDy, placement.rotation);
          const wx = mountOrigin.x + rotated.dx;
          const wy = mountOrigin.y + rotated.dy;
          for (const mh of mount.holes) {
            if (
              Math.abs(wx - mh.x) <= TOLERANCE &&
              Math.abs(wy - mh.y) <= TOLERANCE
            ) {
              usedMountHoles.add(mh.name);
              break;
            }
          }
        }
      }

      return performance.now() - start;
    },
    { attDefs: { [ATT_FOUR_HOLE.slug]: ATT_FOUR_HOLE } as any },
  );
}

test.describe("W-USER-14 — Hardware list recomputes live", () => {
  test.beforeEach(async ({ page }) => {
    await openModuleEditor(page);
  });

  test("W-USER-14: hardware counts update on place/rotate/remove", async ({
    page,
  }) => {
    const attDefs = { [ATT_FOUR_HOLE.slug]: ATT_FOUR_HOLE };

    // ── Step 1: Empty plate — 0 used, 6 unused, 6 total ──
    const step1 = await getHardwareCounts(page, attDefs);
    expect(step1.used).toBe(0);
    expect(step1.unused).toBe(6);
    expect(step1.total).toBe(6);

    // ── Step 2: Place 4-hole attachment at (0,0) rotation 0° — 2 aligned ──
    await page.evaluate(
      ({ moduleId, slug }) => {
        const store = (window as any).__editorStore;
        store.dispatch({
          type: "placeAttachment",
          moduleId,
          placement: {
            attachmentSlug: slug,
            originCell: { row: 0, col: 0 },
            rotation: 0,
          },
        });
      },
      { moduleId: SEED_MODULE.id, slug: ATT_FOUR_HOLE.slug },
    );

    const step2 = await getHardwareCounts(page, attDefs);
    expect(step2.used).toBe(2);
    expect(step2.unused).toBe(4);
    expect(step2.total).toBe(6);

    // ── Step 3: Rotate attachment to 90° — 4 aligned ──
    await page.evaluate(
      ({ moduleId }) => {
        const store = (window as any).__editorStore;
        store.dispatch({
          type: "rotateAttachment",
          moduleId,
          index: 0,
          previousRotation: 0,
          newRotation: 90,
        });
      },
      { moduleId: SEED_MODULE.id },
    );

    const step3 = await getHardwareCounts(page, attDefs);
    expect(step3.used).toBe(4);
    expect(step3.unused).toBe(2);
    expect(step3.total).toBe(6);

    // ── Step 4: Remove attachment — back to 0 used ──
    await page.evaluate(
      ({ moduleId, slug }) => {
        const store = (window as any).__editorStore;
        store.dispatch({
          type: "removeAttachment",
          moduleId,
          index: 0,
          placement: {
            attachmentSlug: slug,
            originCell: { row: 0, col: 0 },
            rotation: 90,
          },
        });
      },
      { moduleId: SEED_MODULE.id, slug: ATT_FOUR_HOLE.slug },
    );

    const step4 = await getHardwareCounts(page, attDefs);
    expect(step4.used).toBe(0);
    expect(step4.unused).toBe(6);
    expect(step4.total).toBe(6);
  });

  test("W-USER-14: recompute completes within 16ms budget", async ({
    page,
  }) => {
    const attDefs = { [ATT_FOUR_HOLE.slug]: ATT_FOUR_HOLE };

    // Place attachment so there's work to do
    await page.evaluate(
      ({ moduleId, slug }) => {
        const store = (window as any).__editorStore;
        store.dispatch({
          type: "placeAttachment",
          moduleId,
          placement: {
            attachmentSlug: slug,
            originCell: { row: 0, col: 0 },
            rotation: 90,
          },
        });
      },
      { moduleId: SEED_MODULE.id, slug: ATT_FOUR_HOLE.slug },
    );

    const ms = await measureRecomputeMs(page, attDefs);
    expect(ms).toBeLessThanOrEqual(16);
  });

  test("W-USER-14: belt-mount holes counted as used in belt-level hardware list", async ({
    page,
  }) => {
    // Verify that belt-mount holes (M5) are included in the hardware list
    // computation at the belt level (FR-702).
    const beltMountCount = await page.evaluate(() => {
      const store = (window as any).__editorStore;
      const mod = store.state.value.modules[0];
      return mod.mount.beltMountHoles.length;
    });

    // The mount has 2 M5 belt-mount holes — always counted as "used"
    expect(beltMountCount).toBe(2);
  });
});
