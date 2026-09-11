/**
 * Create-your-own-belt end-to-end flow.
 *
 * Verifies the DoD from
 * specs/belt-editor/handoff-make-editor-usable.md: from /belt-editor/, a user
 * can (1) create a new belt, (2) create a new module with an attachment,
 * (3) place the module on the belt at a chosen angle, (4) save, (5) reload,
 * and (6) see it come back.
 *
 * All interactions happen through the EditorStore surface (exposed on
 * window.__editorStore) so the test doesn't depend on drag pointer physics.
 * Drag is exercised separately in the existing W-USER specs; the goal here
 * is to prove the dispatch → persist → reload cycle is intact.
 */
import { test, expect } from "@playwright/test";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

test.describe("Create-your-own-belt flow", () => {
  test.beforeEach(async ({ page }) => {
    // Start from a clean localStorage so preset overrides + prior test data
    // don't influence assertions.
    await page.goto(siteUrl("belt-editor/?view=belts"));
    await page.evaluate(() => {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("kanix."))
        .forEach((k) => localStorage.removeItem(k));
    });
  });

  test("belt tile click does not crash on the heel-lead module", async ({
    page,
  }) => {
    // Regression: the "walker" preset includes a mountless module (heel-lead)
    // whose null mount used to blow up hardware-list and ModuleLibraryPanel.
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(siteUrl("belt-editor/?view=belts"));
    await page.waitForFunction(() => "__editorStore" in window === false || true);

    // Wait for the preset gallery card to appear then click it.
    const walkerCard = page.getByRole("button", { name: /The Walker/i }).first();
    await walkerCard.waitFor({ state: "visible", timeout: 20_000 });
    await walkerCard.click();

    // The belt-editor view has a "Save Belt" button as its top-right action.
    await expect(
      page.getByRole("button", { name: /Save Belt/i }),
    ).toBeVisible({ timeout: 20_000 });

    expect(errors, "no runtime errors after opening a preset").toEqual([]);
  });

  test("new belt → new module → place → save → reload persists", async ({
    page,
  }) => {
    await page.goto(siteUrl("belt-editor/?view=belts"));

    // Wait for GalleryPage hydration. GalleryPage is client:only="preact", so
    // the "New Belt" button only exists once JS runs.
    const newBeltBtn = page.getByRole("button", { name: "New Belt" });
    await newBeltBtn.waitFor({ state: "visible", timeout: 20_000 });
    await newBeltBtn.click();

    // Belt height dialog — take the default (38mm).
    const createBeltBtn = page
      .getByRole("dialog", { name: "New Belt" })
      .getByRole("button", { name: "Create" });
    await createBeltBtn.click();

    // The belt-editor view should now be visible.
    await expect(
      page.getByRole("button", { name: /Save Belt/i }),
    ).toBeVisible();

    // Capture the belt slug from the URL so we can re-open the same belt
    // after reload.
    const beltSlug = await page.evaluate(() => {
      const url = new URL(window.location.href);
      return url.searchParams.get("belt");
    });
    expect(beltSlug).toBeTruthy();

    // Drive the rest through the exposed editor store on the module editor
    // page — this avoids brittle drag-and-drop coordinates while still
    // exercising the real dispatch → persist path.
    await page.getByRole("button", { name: /Back to Gallery/i }).click();

    // Switch to the Modules view — after the chooser split, the belts and
    // modules galleries live behind separate `?view=` panes.
    await page.goto(siteUrl("belt-editor/?view=modules"));

    // Create a new module (default: plate / 3x2 / 5.3mm — 38mm belt-compatible).
    await page.getByRole("button", { name: "New Module" }).click();
    // Wait for the New Module dialog, then submit its Create.
    const newModuleCreate = page
      .getByRole("dialog", { name: "New Module" })
      .getByRole("button", { name: "Create" });
    await newModuleCreate.click();

    // The module-editor page loads at /belt-editor/new/?moduleId=...
    await page.waitForURL(/\/belt-editor\/new\/\?moduleId=/, {
      timeout: 20_000,
    });

    // Wait for the Palette to hydrate (its search input is a stable anchor).
    await page.getByPlaceholder("Filter attachments…").waitFor({
      timeout: 20_000,
    });
    // Wait for the editor store to expose the loaded module.
    await page.waitForFunction(
      () => {
        const store = (
          window as unknown as {
            __editorStore?: { state: { value: { modules: Array<unknown> } } };
          }
        ).__editorStore;
        return !!store && store.state.value.modules.length > 0;
      },
      { timeout: 20_000 },
    );

    // Dispatch the placement through the store — bypasses pointer-drag physics
    // while still exercising the real dispatch + persistence path (the click
    // and drag paths converge on the same action).
    const moduleId = await page.evaluate(() => {
      const store = (
        window as unknown as {
          __editorStore?: {
            state: { value: { modules: Array<{ id: string }> } };
            dispatch: (action: unknown) => void;
            save: () => void;
          };
        }
      ).__editorStore!;
      const modId = store.state.value.modules[0].id;
      store.dispatch({
        type: "placeAttachment",
        moduleId: modId,
        placement: {
          attachmentSlug: "clicker-holder",
          variantId: "38mm",
          originCell: { row: 0, col: 0 },
          rotation: 0,
        },
      });
      store.save();
      return modId;
    });
    expect(moduleId).toBeTruthy();

    // The placement is added to state.modules[0].attachments — confirm via
    // the store (the 3D editor doesn't emit a hardware-count HUD).
    await page.waitForFunction(
      () => {
        const store = (
          window as unknown as {
            __editorStore?: {
              state: { value: { modules: Array<{ attachments: unknown[] }> } };
            };
          }
        ).__editorStore;
        return !!store && (store.state.value.modules[0]?.attachments.length ?? 0) > 0;
      },
      { timeout: 5_000 },
    );

    // Head back to the gallery, open the new belt, place the module as a slot
    // at 90° via the store to avoid dragging.
    await page.goto(siteUrl(`belt-editor/?belt=${beltSlug}`));
    await expect(
      page.getByRole("button", { name: /Save Belt/i }),
    ).toBeVisible({ timeout: 20_000 });

    // Wire the module onto the belt through the exposed store, then save.
    const placed = await page.evaluate(
      ({ moduleId }) => {
        const store = (
          window as unknown as {
            __editorStore?: {
              dispatch: (action: unknown) => void;
              save: () => void;
              state: { value: { belt: { slots: Array<unknown> } } };
            };
          }
        ).__editorStore;
        if (!store) return false;
        store.dispatch({
          type: "placeSlot",
          slot: { kind: "single", moduleId, angleDeg: 90 },
        });
        store.save();
        return store.state.value.belt.slots.length;
      },
      { moduleId },
    );
    expect(placed).toBeGreaterThan(0);

    // Reload and verify the belt + module survive a full round trip through
    // localStorage.
    await page.reload();
    await expect(
      page.getByRole("button", { name: /Save Belt/i }),
    ).toBeVisible({ timeout: 20_000 });

    const survived = await page.evaluate(
      ({ moduleId }) => {
        const store = (
          window as unknown as {
            __editorStore?: {
              state: {
                value: {
                  belt: {
                    slots: Array<{ kind: string; moduleId?: string; angleDeg: number }>;
                  };
                  modules: Array<{ id: string; attachments: Array<{ attachmentSlug: string }> }>;
                };
              };
            };
          }
        ).__editorStore;
        if (!store) return null;
        const belt = store.state.value.belt;
        const slot = belt.slots.find(
          (s) => s.kind === "single" && s.moduleId === moduleId,
        );
        const mod = store.state.value.modules.find((m) => m.id === moduleId);
        return {
          hasSlot: !!slot,
          angle: slot?.angleDeg,
          attachmentCount: mod?.attachments.length ?? 0,
        };
      },
      { moduleId },
    );

    expect(survived, "belt state present after reload").not.toBeNull();
    expect(survived?.hasSlot).toBe(true);
    expect(survived?.angle).toBe(90);
    expect(survived?.attachmentCount).toBeGreaterThan(0);
  });
});
