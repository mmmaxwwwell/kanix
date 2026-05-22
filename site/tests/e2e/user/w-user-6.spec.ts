/**
 * W-USER-6 — Export and re-import a bundle.
 *
 * Tests the export/import round-trip workflow: seed 2 Modules + 1 Belt,
 * export with one module unchecked, clear localStorage, import the file,
 * and verify the imported entries appear in the gallery.
 *
 * Note: editor components use BEM class names without CSS, so elements
 * may have 0 dimensions. Tests use toBeAttached() and evaluate-clicks.
 *
 * Run with: npm run test:e2e -- --grep "W-USER-6"
 */
import { test, expect, type Page } from "@playwright/test";
import * as path from "path";
import * as fs from "fs";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

/** Minimal valid HoleSpec for seed data. */
function h(name: string, x: number, y: number) {
  return { name, x, y, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" };
}

/** 9 bolt holes for a 3x3 grid (minimum required by schema). */
const PLATE_HOLES = [
  h("bolt_1_1", 0, 0), h("bolt_2_1", 10, 0), h("bolt_3_1", 20, 0),
  h("bolt_1_2", 0, 10), h("bolt_2_2", 10, 10), h("bolt_3_2", 20, 10),
  h("bolt_1_3", 0, 20), h("bolt_2_3", 10, 20), h("bolt_3_3", 20, 20),
];

/** 2 belt mount holes (minimum required by schema). */
const BELT_HOLES = [h("belt_1", 5, -5), h("belt_2", 15, -5)];

/** A minimal valid AttachmentPlacement (at cell 0,0 with no rotation). */
const DUMMY_PLACEMENT = {
  attachmentSlug: "attachment-loop",
  originCell: { row: 0, col: 0 },
  rotation: 0 as const,
};

/** Two modules + one belt seeded into localStorage. */
const SEED_MODULE_A = {
  id: "export-mod-a",
  name: "Export Module Alpha",
  mount: {
    kind: "plate" as const,
    slug: "plate-3x3-52x6.5",
    name: "Plate 3x3 52x6.5",
    grid: "3x3" as const,
    thickness: 6.5,
    beltWidth: 52 as const,
    scadFile: "scad/plate-3x3-52x6.5.scad",
    stlFile: "plate-3x3-52x6.5.stl",
    holes: PLATE_HOLES,
    beltMountHoles: BELT_HOLES,
  },
  attachments: [DUMMY_PLACEMENT],
};

const SEED_MODULE_B = {
  id: "export-mod-b",
  name: "Export Module Beta",
  mount: {
    kind: "plate" as const,
    slug: "plate-3x3-52x6.5",
    name: "Plate 3x3 52x6.5",
    grid: "3x3" as const,
    thickness: 6.5,
    beltWidth: 52 as const,
    scadFile: "scad/plate-3x3-52x6.5.scad",
    stlFile: "plate-3x3-52x6.5.stl",
    holes: PLATE_HOLES,
    beltMountHoles: BELT_HOLES,
  },
  attachments: [DUMMY_PLACEMENT],
};

const SEED_BELT = {
  slug: "export-test-belt",
  name: "Export Test Belt",
  width: 52,
  slots: [
    { kind: "single", moduleId: "export-mod-a", angleDeg: 90 },
    { kind: "single", moduleId: "export-mod-b", angleDeg: 180 },
  ],
};

/** Seed localStorage with 2 modules + 1 belt. */
async function seedData(page: Page): Promise<void> {
  const url = siteUrl("belt-editor/");
  await page.goto(url, { waitUntil: "commit" });
  await page.evaluate(
    ([modA, modB, belt]) => {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("kanix."))
        .forEach((k) => localStorage.removeItem(k));
      localStorage.setItem("kanix.modules.v1", JSON.stringify([modA, modB]));
      localStorage.setItem("kanix.belts.v1", JSON.stringify([belt]));
    },
    [SEED_MODULE_A, SEED_MODULE_B, SEED_BELT] as const,
  );
}

/** Click a button that may have 0 dimensions (unstyled BEM component). */
async function clickButton(page: Page, selector: string): Promise<void> {
  const btn = page.locator(selector);
  await expect(btn).toBeAttached();
  // Schedule click via setTimeout so evaluate returns before Preact's
  // synchronous signal → re-render → showModal chain runs.
  await btn.evaluate((el: HTMLElement) => {
    setTimeout(() => el.click(), 0);
  });
  // Allow signal propagation + rerender
  await page.waitForTimeout(500);
}

/** Wait for dialog to have the open attribute (showModal was called). */
async function waitForDialogOpen(
  page: Page,
  ariaLabel: string,
): Promise<void> {
  await page.waitForFunction(
    (label) => {
      const d = document.querySelector(
        `dialog[aria-label="${label}"]`,
      ) as HTMLDialogElement | null;
      return d?.open === true;
    },
    ariaLabel,
    { timeout: 5000 },
  );
}

test.describe("W-USER-6 — Export and re-import a bundle", () => {
  test.beforeEach(async ({ page }) => {
    // Patch showModal to hide <input type="file"> elements before opening.
    // Chromium's autofocus algorithm inside showModal can hang headless
    // builds when the first focusable element is a file input.
    // Patch showModal to use show() — avoids headless Chromium hang when
    // the dialog contains an <input type="file">.
    await page.addInitScript(() => {
      const _show = HTMLDialogElement.prototype.show;
      HTMLDialogElement.prototype.showModal = function (
        this: HTMLDialogElement,
      ) {
        console.log("[PATCH] showModal→show, open=" + this.open);
        if (!this.open) _show.call(this);
      };
    });
    await seedData(page);
  });

  test("W-USER-6: export with selection, clear, import round-trip", async ({
    page,
  }) => {
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "load" });

    // Wait for gallery to render with seeded data
    await expect(
      page.locator('.gallery__card-name:has-text("Export Test Belt")'),
    ).toBeAttached();

    // Step 1: Click "Export" button
    await clickButton(page, ".gallery__action--export");
    await waitForDialogOpen(page, "Export");

    const dialog = page.locator('dialog[aria-label="Export"]');

    // Should show Modules and Belts sections with checkboxes
    await expect(
      dialog.locator(
        '.import-export-dialog__section-title:has-text("Modules")',
      ),
    ).toBeAttached();
    await expect(
      dialog.locator(
        '.import-export-dialog__section-title:has-text("Belts")',
      ),
    ).toBeAttached();

    // Step 2: Uncheck Module Beta by clicking its checkbox
    const betaCheckbox = dialog
      .locator("label", { hasText: "Export Module Beta" })
      .locator('input[type="checkbox"]');
    await expect(betaCheckbox).toBeAttached();
    // Click to toggle (it starts checked)
    await betaCheckbox.evaluate((el: HTMLElement) => el.click());
    await page.waitForTimeout(100);

    // Verify it's unchecked
    const isChecked = await betaCheckbox.isChecked();
    expect(isChecked).toBe(false);

    // Uncheck ALL modules except "Export Module Alpha"
    const allModuleCheckboxes = dialog
      .locator('.import-export-dialog__section')
      .first()
      .locator('input[type="checkbox"]');
    const moduleCount = await allModuleCheckboxes.count();
    for (let i = 0; i < moduleCount; i++) {
      const cb = allModuleCheckboxes.nth(i);
      const checked = await cb.isChecked();
      const labelText = await cb.locator("..").textContent();
      if (checked && labelText && !labelText.includes("Export Module Alpha")) {
        await cb.evaluate((el: HTMLElement) => el.click());
        await page.waitForTimeout(50);
      }
    }

    // Uncheck ALL belts except "Export Test Belt"
    const beltSections = dialog.locator('.import-export-dialog__section');
    const beltSection = beltSections.last();
    const allBeltCheckboxes = beltSection.locator('input[type="checkbox"]');
    const beltCount = await allBeltCheckboxes.count();
    for (let i = 0; i < beltCount; i++) {
      const cb = allBeltCheckboxes.nth(i);
      const checked = await cb.isChecked();
      const labelText = await cb.locator("..").textContent();
      if (checked && labelText && !labelText.includes("Export Test Belt")) {
        await cb.evaluate((el: HTMLElement) => el.click());
        await page.waitForTimeout(50);
      }
    }

    // Intercept download
    const downloadPromise = page.waitForEvent("download");
    const exportConfirmBtn = dialog.locator(
      ".import-export-dialog__btn--export",
    );
    await exportConfirmBtn.evaluate((el: HTMLElement) => el.click());

    const download = await downloadPromise;
    const filename = download.suggestedFilename();
    expect(filename).toMatch(/^kanix-belt-.*\.json$/);

    // Save and verify
    const downloadPath = path.join(
      "/tmp",
      `w-user-6-export-${Date.now()}.json`,
    );
    await download.saveAs(downloadPath);
    const fileContent = fs.readFileSync(downloadPath, "utf-8");
    const bundle = JSON.parse(fileContent);

    expect(bundle.schemaVersion).toBe(1);
    // Only Module Alpha should be in the export
    expect(bundle.modules).toHaveLength(1);
    expect(bundle.modules[0].id).toBe("export-mod-a");
    expect(bundle.modules[0].name).toBe("Export Module Alpha");
    expect(bundle.belts).toHaveLength(1);
    expect(bundle.belts[0].slug).toBe("export-test-belt");

    // Step 3: Clear localStorage
    await page.evaluate(() => {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("kanix."))
        .forEach((k) => localStorage.removeItem(k));
    });
    await page.goto(url, { waitUntil: "load" });

    // Verify gallery no longer has our belt
    await expect(
      page.locator('.gallery__card-name:has-text("Export Test Belt")'),
    ).not.toBeAttached();

    // Step 4: Click "Import" button
    await clickButton(page, ".gallery__action--import");
    await waitForDialogOpen(page, "Import");

    const importDialog = page.locator('dialog[aria-label="Import"]');

    // Choose the exported file
    const fileInput = importDialog.locator('input[type="file"]');
    await expect(fileInput).toBeAttached();
    await fileInput.setInputFiles(downloadPath);

    // Wait for file to be parsed and entries to appear (FileReader is async)
    await expect(
      importDialog.locator(
        '.import-export-dialog__section-title:has-text("Modules")',
      ),
    ).toBeAttached({ timeout: 10000 });

    // Step 5: Click "Import" confirm button
    const importConfirmBtn = importDialog.locator(
      ".import-export-dialog__btn--import",
    );
    await expect(importConfirmBtn).toBeAttached();
    await importConfirmBtn.evaluate((el: HTMLElement) => el.click());
    await page.waitForTimeout(200);

    // Toast should confirm import
    const toast = page.locator('[role="status"]');
    await expect(toast).toBeAttached();
    const toastText = await toast.textContent();
    expect(toastText).toContain("Imported");

    // Gallery should show the imported entries
    await expect(
      page.locator('.gallery__card-name:has-text("Export Test Belt")'),
    ).toBeAttached();
    await expect(
      page.locator('.gallery__card-name:has-text("Export Module Alpha")'),
    ).toBeAttached();

    // Module Beta should NOT be present (excluded from export)
    await expect(
      page.locator('.gallery__card-name:has-text("Export Module Beta")'),
    ).not.toBeAttached();

    fs.unlinkSync(downloadPath);
  });

  test("W-USER-6: malformed JSON import shows error", async ({ page }) => {
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "load" });

    await expect(
      page.locator('.gallery__card-name:has-text("Export Test Belt")'),
    ).toBeAttached();

    const badFilePath = path.join("/tmp", `w-user-6-bad-${Date.now()}.json`);
    fs.writeFileSync(badFilePath, "{ not valid json !!!");

    await clickButton(page, ".gallery__action--import");
    await waitForDialogOpen(page, "Import");

    const importDialog = page.locator('dialog[aria-label="Import"]');
    const fileInput = importDialog.locator('input[type="file"]');
    await fileInput.setInputFiles(badFilePath);

    // Error message should appear
    const errorMsg = importDialog.locator(
      '.import-export-dialog__error[role="alert"]',
    );
    await expect(errorMsg).toBeAttached();
    const errorText = await errorMsg.textContent();
    expect(errorText).toContain("not valid JSON");

    fs.unlinkSync(badFilePath);
  });

  test("W-USER-6: newer schemaVersion import shows error", async ({
    page,
  }) => {
    const url = siteUrl("belt-editor/");
    await page.goto(url, { waitUntil: "load" });

    await expect(
      page.locator('.gallery__card-name:has-text("Export Test Belt")'),
    ).toBeAttached();

    const futureBundle = {
      schemaVersion: 999,
      modules: [],
      belts: [],
    };
    const futurePath = path.join(
      "/tmp",
      `w-user-6-future-${Date.now()}.json`,
    );
    fs.writeFileSync(futurePath, JSON.stringify(futureBundle));

    await clickButton(page, ".gallery__action--import");
    await waitForDialogOpen(page, "Import");

    const importDialog = page.locator('dialog[aria-label="Import"]');
    const fileInput = importDialog.locator('input[type="file"]');
    await fileInput.setInputFiles(futurePath);

    const errorMsg = importDialog.locator(
      '.import-export-dialog__error[role="alert"]',
    );
    await expect(errorMsg).toBeAttached();
    const errorText = await errorMsg.textContent();
    expect(errorText).toContain("newer");

    fs.unlinkSync(futurePath);
  });
});
