/**
 * W-USER-10 — Undo and redo a long action sequence.
 *
 * Tests FR-800..FR-803, SC-010: dispatch 7 actions (4 placements +
 * 2 rotations + 1 variant swap), undo all 7, then redo all 7.
 * State after redo must be byte-identical to the post-action state.
 *
 * Undo/redo is invoked via the store API (store.undo() / store.redo())
 * which is the same code path the keyboard shortcuts (Ctrl+Z /
 * Ctrl+Shift+Z) and the UndoRedoToolbar buttons delegate to.
 *
 * Edge cases:
 *   E1: Undo when stack is empty → no-op (no error).
 *   E2: Save between step 1 and step 2 → undo still works for
 *       in-memory actions; the save itself is NOT undoable (FR-803).
 *
 * Performance budget: each undo/redo ≤50ms.
 *
 * Run with: npm run test:e2e -- --grep "W-USER-10"
 */
import { test, expect, type Page } from "@playwright/test";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

const SEED_MODULE = {
  id: "undo-test-mod",
  name: "Undo Test Module",
  mount: {
    kind: "plate" as const,
    slug: "plate-3x2-38x5.3",
    name: "Plate 3x2 38x5.3",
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
    ],
  },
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
}

/**
 * Dispatch 7 actions to the store: 4 placements, 2 rotations, 1 variant swap.
 * Returns the serialized state after all actions for comparison.
 */
async function dispatch7Actions(page: Page): Promise<string> {
  return page.evaluate((moduleId: string) => {
    const store = (window as any).__editorStore;

    // Initialize active state with the seeded module (empty attachments)
    store.state.value = {
      modules: [
        {
          ...JSON.parse(localStorage.getItem("kanix.modules.v1")!)[0],
          attachments: [],
        },
      ],
      belt: store.state.value.belt,
    };

    // Action 1-4: place 4 attachments at different cells
    for (const [slug, row, col] of [
      ["att-a", 0, 0],
      ["att-b", 0, 1],
      ["att-c", 1, 0],
      ["att-d", 1, 1],
    ] as const) {
      store.dispatch({
        type: "placeAttachment",
        moduleId,
        placement: {
          attachmentSlug: slug,
          variantId: undefined,
          originCell: { row, col },
          rotation: 0,
        },
      });
    }

    // Action 5-6: rotate 2 of them
    store.dispatch({
      type: "rotateAttachment",
      moduleId,
      index: 0,
      previousRotation: 0,
      newRotation: 90,
    });
    store.dispatch({
      type: "rotateAttachment",
      moduleId,
      index: 1,
      previousRotation: 0,
      newRotation: 180,
    });

    // Action 7: swap a variant
    store.dispatch({
      type: "swapVariant",
      moduleId,
      index: 2,
      previousVariantId: undefined,
      newVariantId: "variant-x",
    });

    return JSON.stringify(store.state.value);
  }, SEED_MODULE.id);
}

/** Read the store's current state as a JSON string. */
async function readState(page: Page): Promise<string> {
  return page.evaluate(() =>
    JSON.stringify((window as any).__editorStore.state.value),
  );
}

/** Read the number of attachments on the first module in state. */
async function readAttachmentCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const mods = (window as any).__editorStore.state.value.modules;
    return mods.length > 0 ? mods[0].attachments.length : 0;
  });
}

/** Read canUndo / canRedo signal values from the store. */
async function readUndoRedoState(
  page: Page,
): Promise<{ canUndo: boolean; canRedo: boolean }> {
  return page.evaluate(() => {
    const s = (window as any).__editorStore;
    return { canUndo: s.canUndo.value as boolean, canRedo: s.canRedo.value as boolean };
  });
}

/** Call store.undo() N times, returning success booleans. */
async function undoN(page: Page, n: number): Promise<boolean[]> {
  return page.evaluate((count: number) => {
    const store = (window as any).__editorStore;
    return Array.from({ length: count }, () => store.undo());
  }, n);
}

/** Call store.redo() N times, returning success booleans. */
async function redoN(page: Page, n: number): Promise<boolean[]> {
  return page.evaluate((count: number) => {
    const store = (window as any).__editorStore;
    return Array.from({ length: count }, () => store.redo());
  }, n);
}

test.describe("W-USER-10 — Undo and redo a long action sequence", () => {
  test.beforeEach(async ({ page }) => {
    await openModuleEditor(page);
  });

  test("W-USER-10: undo 7 actions returns to empty, redo restores byte-identical state", async ({
    page,
  }) => {
    // Step 1: dispatch 7 actions and snapshot the state
    const stateAfterActions = await dispatch7Actions(page);

    // Verify 4 attachments are placed
    expect(await readAttachmentCount(page)).toBe(4);

    // canUndo true, canRedo false
    const pre = await readUndoRedoState(page);
    expect(pre.canUndo).toBe(true);
    expect(pre.canRedo).toBe(false);

    // Step 2: undo all 7 actions
    const undoResults = await undoN(page, 7);
    expect(undoResults).toEqual(Array(7).fill(true));

    // Editor returns to empty plate (0 attachments)
    expect(await readAttachmentCount(page)).toBe(0);

    // Undo stack empty, redo stack full
    const postUndo = await readUndoRedoState(page);
    expect(postUndo.canUndo).toBe(false);
    expect(postUndo.canRedo).toBe(true);

    // Step 3: redo all 7 actions
    const redoResults = await redoN(page, 7);
    expect(redoResults).toEqual(Array(7).fill(true));

    // State byte-identical to post-step-1 (no state divergence)
    expect(await readState(page)).toBe(stateAfterActions);

    // Redo stack empty, undo stack full
    const postRedo = await readUndoRedoState(page);
    expect(postRedo.canUndo).toBe(true);
    expect(postRedo.canRedo).toBe(false);
  });

  test("W-USER-10 E1: undo on empty stack is a no-op", async ({ page }) => {
    // No actions dispatched — undo stack is empty
    expect((await readUndoRedoState(page)).canUndo).toBe(false);

    // Capture state
    const stateBefore = await readState(page);

    // Attempt undo — returns false (no-op)
    const results = await undoN(page, 1);
    expect(results[0]).toBe(false);

    // State unchanged
    expect(await readState(page)).toBe(stateBefore);

    // No error toast visible
    const toast = page.locator(".toast--error");
    await expect(toast).not.toBeAttached({ timeout: 1000 });
  });

  test("W-USER-10 E2: save between actions and undo — undo works, save not undoable", async ({
    page,
  }) => {
    // Dispatch 7 actions
    await dispatch7Actions(page);

    // Save — not undoable per FR-803
    await page.evaluate(() => (window as any).__editorStore.save());

    // Undo should still be available (7 actions on stack)
    expect((await readUndoRedoState(page)).canUndo).toBe(true);

    // Undo all 7 actions
    const undoResults = await undoN(page, 7);
    expect(undoResults).toEqual(Array(7).fill(true));

    // State empty (0 attachments) — save was not pushed onto undo stack
    expect(await readAttachmentCount(page)).toBe(0);

    // One more undo attempt — returns false (stack exhausted, no "undo save")
    const extra = await undoN(page, 1);
    expect(extra[0]).toBe(false);

    expect((await readUndoRedoState(page)).canUndo).toBe(false);
  });

  test("W-USER-10: each undo/redo completes within 50ms performance budget", async ({
    page,
  }) => {
    await dispatch7Actions(page);

    // Measure undo performance
    const undoTimings = await page.evaluate(() => {
      const store = (window as any).__editorStore;
      const timings: number[] = [];
      for (let i = 0; i < 7; i++) {
        const start = performance.now();
        store.undo();
        timings.push(performance.now() - start);
      }
      return timings;
    });

    for (const t of undoTimings) {
      expect(t).toBeLessThanOrEqual(50);
    }

    // Measure redo performance
    const redoTimings = await page.evaluate(() => {
      const store = (window as any).__editorStore;
      const timings: number[] = [];
      for (let i = 0; i < 7; i++) {
        const start = performance.now();
        store.redo();
        timings.push(performance.now() - start);
      }
      return timings;
    });

    for (const t of redoTimings) {
      expect(t).toBeLessThanOrEqual(50);
    }
  });
});
