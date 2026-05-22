/**
 * W-USER-4 — Create a new Module from scratch.
 *
 * Tests that the /belt-editor/ gallery lets the user create a new Module
 * via the "New Module" dialog (mount type + grid + thickness), navigate
 * to the module editor, and verify the module is persisted in localStorage.
 *
 * Run with: npm run test:e2e -- --grep "W-USER-4"
 */
import { test, expect, type Page } from "@playwright/test";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

test.describe("W-USER-4 — Create a new Module from scratch", () => {
  test.beforeEach(async ({ page }) => {
    // Clean localStorage for clean-slate precondition.
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "commit" });
    await page.evaluate(() => {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("kanix."))
        .forEach((k) => localStorage.removeItem(k));
    });
  });

  test("W-USER-4: gallery shows New Module button", async ({ page }) => {
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "load" });

    // Gallery renders with "New Module" button.
    const newModuleBtn = page.locator("button.gallery__action", {
      hasText: "New Module",
    });
    await expect(newModuleBtn).toBeVisible();

    // "New Belt" button also visible.
    const newBeltBtn = page.locator("button.gallery__action", {
      hasText: "New Belt",
    });
    await expect(newBeltBtn).toBeVisible();
  });

  test("W-USER-4: New Module dialog opens with mount and grid selectors", async ({
    page,
  }) => {
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "load" });

    // Click "New Module".
    const newModuleBtn = page.locator("button.gallery__action", {
      hasText: "New Module",
    });
    await newModuleBtn.click();

    // Dialog opens.
    const dialog = page.locator('[role="dialog"][aria-label="New Module"]');
    await expect(dialog).toBeVisible();

    // Mount type selector present.
    const mountSelect = dialog.locator("#new-module-mount-kind");
    await expect(mountSelect).toBeVisible();

    // Grid selector present.
    const gridSelect = dialog.locator("#new-module-grid");
    await expect(gridSelect).toBeVisible();

    // Create and Cancel buttons present.
    const createBtn = dialog.locator("button", { hasText: "Create" });
    await expect(createBtn).toBeVisible();
    const cancelBtn = dialog.locator("button", { hasText: "Cancel" });
    await expect(cancelBtn).toBeVisible();
  });

  test("W-USER-4: select Plate + 3x3, thickness picker shows 6.5mm and 12mm", async ({
    page,
  }) => {
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "load" });

    // Open New Module dialog.
    await page
      .locator("button.gallery__action", { hasText: "New Module" })
      .click();
    const dialog = page.locator('[role="dialog"][aria-label="New Module"]');
    await expect(dialog).toBeVisible();

    // Select Plate mount type.
    await dialog.locator("#new-module-mount-kind").selectOption("plate");

    // Select 3x3 grid (52mm belt).
    await dialog.locator("#new-module-grid").selectOption("3x3");

    // Thickness picker should appear with 6.5mm and 12mm options.
    const thicknessSelect = dialog.locator("#new-module-thickness");
    await expect(thicknessSelect).toBeVisible();

    // Verify available options.
    const options = await thicknessSelect.locator("option").allTextContents();
    expect(options).toContain("6.5mm");
    expect(options).toContain("12mm");
  });

  test("W-USER-4: create module navigates to editor with moduleId in URL", async ({
    page,
  }) => {
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "load" });

    // Open New Module dialog.
    await page
      .locator("button.gallery__action", { hasText: "New Module" })
      .click();
    const dialog = page.locator('[role="dialog"][aria-label="New Module"]');
    await expect(dialog).toBeVisible();

    // Select Plate + 3x3 grid.
    await dialog.locator("#new-module-mount-kind").selectOption("plate");
    await dialog.locator("#new-module-grid").selectOption("3x3");

    // Default thickness for 52mm belt is 6.5mm. Click Create.
    await dialog.locator("button", { hasText: "Create" }).click();

    // Should navigate to the module editor page with moduleId param.
    await page.waitForURL(/belt-editor\/new\/?\?moduleId=/);

    // The URL contains a moduleId.
    const currentUrl = new URL(page.url());
    const moduleId = currentUrl.searchParams.get("moduleId");
    expect(moduleId).toBeTruthy();
  });

  test("W-USER-4: new module is persisted in localStorage", async ({
    page,
  }) => {
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "load" });

    // Open New Module dialog.
    await page
      .locator("button.gallery__action", { hasText: "New Module" })
      .click();
    const dialog = page.locator('[role="dialog"][aria-label="New Module"]');
    await expect(dialog).toBeVisible();

    // Select Plate + 3x3.
    await dialog.locator("#new-module-mount-kind").selectOption("plate");
    await dialog.locator("#new-module-grid").selectOption("3x3");

    // Click Create.
    await dialog.locator("button", { hasText: "Create" }).click();

    // Wait for navigation to the module editor page.
    await page.waitForURL(/belt-editor\/new\/?\?moduleId=/);

    // Extract moduleId from URL.
    const currentUrl = new URL(page.url());
    const moduleId = currentUrl.searchParams.get("moduleId");
    expect(moduleId).toBeTruthy();

    // Verify module was saved to localStorage under kanix.modules.v1.
    const stored = await page.evaluate(() => {
      const raw = localStorage.getItem("kanix.modules.v1");
      return raw ? JSON.parse(raw) : null;
    });

    expect(stored).toBeTruthy();
    expect(Array.isArray(stored)).toBe(true);
    expect(stored.length).toBeGreaterThanOrEqual(1);

    // Find the created module.
    const created = stored.find(
      (m: { id: string }) => m.id === moduleId,
    );
    expect(created).toBeTruthy();
    expect(created.mount.kind).toBe("plate");
    expect(created.mount.grid).toBe("3x3");
    expect(created.mount.thickness).toBe(6.5);
  });

  test("W-USER-4: module editor loads with correct module data", async ({
    page,
  }) => {
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "load" });

    // Create a new Plate + 3x3 module.
    await page
      .locator("button.gallery__action", { hasText: "New Module" })
      .click();
    const dialog = page.locator('[role="dialog"][aria-label="New Module"]');
    await expect(dialog).toBeVisible();
    await dialog.locator("#new-module-mount-kind").selectOption("plate");
    await dialog.locator("#new-module-grid").selectOption("3x3");
    await dialog.locator("button", { hasText: "Create" }).click();

    // Wait for module editor page.
    await page.waitForURL(/belt-editor\/new\/?\?moduleId=/);

    // The module editor page should show the module info.
    const editorPage = page.locator(".module-editor-page");
    await expect(editorPage).toBeAttached();

    // Should NOT show the empty/placeholder state.
    const emptyState = page.locator(".module-editor-page--empty");
    await expect(emptyState).not.toBeAttached();

    // Module header should show mount info (Plate 3x3).
    const header = page.locator(".module-editor-page__header");
    await expect(header).toContainText("Plate");
    await expect(header).toContainText("3x3");

    // Back to Gallery link should be present.
    const backLink = header.locator("a", { hasText: "Back to Gallery" });
    await expect(backLink).toBeVisible();
  });

  test("W-USER-4: cancel closes dialog without creating module", async ({
    page,
  }) => {
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "load" });

    // Open New Module dialog.
    await page
      .locator("button.gallery__action", { hasText: "New Module" })
      .click();
    const dialog = page.locator('[role="dialog"][aria-label="New Module"]');
    await expect(dialog).toBeVisible();

    // Click Cancel.
    await dialog.locator("button", { hasText: "Cancel" }).click();

    // Dialog should close.
    await expect(dialog).not.toBeVisible();

    // No module should have been saved.
    const stored = await page.evaluate(() => {
      const raw = localStorage.getItem("kanix.modules.v1");
      return raw ? JSON.parse(raw) : null;
    });
    expect(stored).toBeNull();

    // Should still be on the gallery page.
    expect(page.url()).toContain("belt-editor");
    expect(page.url()).not.toContain("moduleId");
  });
});
