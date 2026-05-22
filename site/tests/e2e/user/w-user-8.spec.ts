/**
 * W-USER-8 — Reset edited preset to original.
 *
 * Tests the reset preset workflow: seed localStorage with an edited
 * "trainer" preset override, navigate to the gallery, click "Reset to
 * Original", confirm via dialog, and verify the override is removed
 * from localStorage and the bundled preset re-appears.
 *
 * Edge cases: Cancel in confirm dialog leaves the override intact.
 *
 * Run with: npm run test:e2e -- --grep "W-USER-8"
 */
import { test, expect, type Page } from "@playwright/test";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

/**
 * An edited version of the "trainer" preset belt.
 * Same slug as the bundled preset but with modified name/slots
 * so the editor store detects it as a preset override.
 */
const EDITED_TRAINER_BELT = {
  slug: "trainer",
  name: "The Trainer (edited)",
  width: 38,
  slots: [
    { kind: "single", moduleId: "mod-trainer-0", angleDeg: 45 },
    { kind: "single", moduleId: "mod-trainer-1", angleDeg: 90 },
  ],
};

/**
 * Seed localStorage with an edited trainer preset override.
 * This creates a user-saved belt with the same slug as the bundled
 * "trainer" preset, which makes `hasPresetOverride("trainer")` return true.
 */
async function seedEditedTrainer(page: Page): Promise<void> {
  const url = siteUrl("belt-editor/");
  await page.goto(url, { waitUntil: "commit" });
  await page.evaluate(
    (belt) => {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("kanix."))
        .forEach((k) => localStorage.removeItem(k));
      localStorage.setItem("kanix.belts.v1", JSON.stringify([belt]));
    },
    EDITED_TRAINER_BELT,
  );
}

test.describe("W-USER-8 — Reset edited preset to original", () => {
  test("W-USER-8: reset confirm dialog appears and resets preset on confirm", async ({
    page,
  }) => {
    // Seed an edited trainer preset into localStorage
    await seedEditedTrainer(page);
    const editorUrl = siteUrl("belt-editor/");
    await page.goto(editorUrl, { waitUntil: "load" });

    // The trainer belt should appear in the gallery
    const trainerCard = page.locator('.gallery__card:has-text("Trainer")');
    await expect(trainerCard).toBeAttached({ timeout: 10000 });

    // "Reset to Original" button should be visible (preset has override).
    // aria-label uses the overridden belt name from allBelts.
    const resetBtn = page.locator("button.gallery__reset");
    await expect(resetBtn).toBeAttached();

    // Click "Reset to Original"
    await resetBtn.click();

    // Confirm dialog should appear
    const dialog = page.locator(
      '[role="alertdialog"][aria-label="Confirm Reset to Original"]',
    );
    await expect(dialog).toBeVisible();

    // Dialog text matches the expected message
    const dialogText = await dialog.textContent();
    expect(dialogText).toContain("discard your changes");
    expect(dialogText).toContain("bundled default");
    expect(dialogText).toContain("cannot be undone");

    // Click "Reset" to confirm
    await dialog.locator("button", { hasText: "Reset" }).click();

    // Dialog should close
    await expect(dialog).not.toBeAttached({ timeout: 5000 });

    // Verify localStorage no longer has the trainer override
    const beltsInStorage = await page.evaluate(() => {
      const raw = localStorage.getItem("kanix.belts.v1");
      return raw ? JSON.parse(raw) : [];
    });
    const trainerOverride = beltsInStorage.find(
      (b: { slug: string }) => b.slug === "trainer",
    );
    expect(trainerOverride).toBeFalsy();

    // The trainer belt should still appear in the gallery (from bundled data)
    const trainerCardAfter = page.locator('.gallery__card:has-text("Trainer")');
    await expect(trainerCardAfter).toBeAttached();

    // "Reset to Original" button should no longer be visible
    // (no override means no reset button)
    await expect(resetBtn).not.toBeAttached({ timeout: 5000 });
  });

  test("W-USER-8 E1: cancel in confirm dialog preserves the override", async ({
    page,
  }) => {
    // Seed an edited trainer preset
    await seedEditedTrainer(page);
    const editorUrl = siteUrl("belt-editor/");
    await page.goto(editorUrl, { waitUntil: "load" });

    // Click "Reset to Original"
    const resetBtn = page.locator("button.gallery__reset");
    await expect(resetBtn).toBeAttached({ timeout: 10000 });
    await resetBtn.click();

    // Confirm dialog appears
    const dialog = page.locator(
      '[role="alertdialog"][aria-label="Confirm Reset to Original"]',
    );
    await expect(dialog).toBeVisible();

    // Click "Cancel"
    await dialog.locator("button", { hasText: "Cancel" }).click();

    // Dialog closes
    await expect(dialog).not.toBeAttached({ timeout: 5000 });

    // localStorage still has the trainer override
    const beltsInStorage = await page.evaluate(() => {
      const raw = localStorage.getItem("kanix.belts.v1");
      return raw ? JSON.parse(raw) : [];
    });
    const trainerOverride = beltsInStorage.find(
      (b: { slug: string }) => b.slug === "trainer",
    );
    expect(trainerOverride).toBeTruthy();
    expect(trainerOverride.name).toBe("The Trainer (edited)");

    // "Reset to Original" button is still present
    await expect(resetBtn).toBeAttached();
  });

  test("W-USER-8: reset completes within 200ms performance budget", async ({
    page,
  }) => {
    // Seed an edited trainer preset
    await seedEditedTrainer(page);
    const editorUrl = siteUrl("belt-editor/");
    await page.goto(editorUrl, { waitUntil: "load" });

    // Click "Reset to Original"
    const resetBtn = page.locator("button.gallery__reset");
    await expect(resetBtn).toBeAttached({ timeout: 10000 });
    await resetBtn.click();

    // Confirm dialog appears
    const dialog = page.locator(
      '[role="alertdialog"][aria-label="Confirm Reset to Original"]',
    );
    await expect(dialog).toBeVisible();

    // Measure time for reset operation
    const startTime = Date.now();
    await dialog.locator("button", { hasText: "Reset" }).click();
    await expect(dialog).not.toBeAttached({ timeout: 5000 });
    const elapsed = Date.now() - startTime;

    // Performance budget: reset ≤200ms
    expect(elapsed).toBeLessThanOrEqual(200);
  });
});
