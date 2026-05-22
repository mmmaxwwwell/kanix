/**
 * W-USER-17 — localStorage corruption recovery.
 *
 * Tests that when localStorage contains malformed JSON (e.g. partially
 * written or manually corrupted), the editor still loads gracefully
 * without white-screening. The bundled preset is shown, no unhandled
 * exception occurs, and the corrupted entry is NOT silently rewritten.
 *
 * Run with: npm run test:e2e -- --grep "W-USER-17"
 */
import { test, expect, type Page } from "@playwright/test";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

const CORRUPTED_JSON = '{ "broken": not-json';

/**
 * Seed localStorage with corrupted JSON in kanix.belts.v1.
 * Navigates to a page first so localStorage is accessible for the origin.
 */
async function seedCorruptedStorage(page: Page): Promise<void> {
  const url = siteUrl("belt-editor/");
  await page.goto(url, { waitUntil: "commit" });
  await page.evaluate(
    (corrupt) => {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("kanix."))
        .forEach((k) => localStorage.removeItem(k));
      localStorage.setItem("kanix.belts.v1", corrupt);
    },
    CORRUPTED_JSON,
  );
}

/**
 * Shim requestIdleCallback to fire immediately via requestAnimationFrame.
 */
async function shimIdleCallback(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const orig = window.requestIdleCallback?.bind(window);
    if (orig) {
      window.requestIdleCallback = (cb, opts) => {
        requestAnimationFrame(() =>
          cb({
            didTimeout: false,
            timeRemaining: () => 50,
          } as IdleDeadline),
        );
        return orig(cb, opts);
      };
    }
  });
}

test.describe("W-USER-17 — localStorage corruption recovery", () => {
  test.beforeEach(async ({ page }) => {
    await shimIdleCallback(page);
  });

  test("W-USER-17: editor loads with corrupted localStorage — bundled presets shown, no crash", async ({
    page,
  }) => {
    // Collect JS errors during the test
    const jsErrors: string[] = [];
    page.on("pageerror", (err) => jsErrors.push(err.message));

    // Collect console warnings to confirm corruption was detected
    const warnings: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "warning") warnings.push(msg.text());
    });

    // Seed corrupted JSON into kanix.belts.v1
    await seedCorruptedStorage(page);

    // Load /loadouts/trainer/ — should not white-screen
    const loadoutUrl = siteUrl("loadouts/trainer/");
    await page.goto(loadoutUrl, { waitUntil: "load" });

    // The page should render without crashing — the editor island hydrates
    // from SSR props, not localStorage. The static content should be visible.
    await expect(page.locator("body")).toBeVisible();
    // No unhandled JS exceptions
    expect(jsErrors).toHaveLength(0);

    // Now navigate to /belt-editor/ which uses EditorStore (reads localStorage).
    // This is where the corruption recovery actually matters.
    const editorUrl = siteUrl("belt-editor/");
    await page.goto(editorUrl, { waitUntil: "load" });

    // The gallery page should load — bundled presets should be visible.
    // EditorStore's KV.read() returns null on corrupted JSON, falling back
    // to empty user data, so only system (bundled) belts are shown.
    const galleryCard = page.locator(".gallery__card");
    await expect(galleryCard.first()).toBeAttached({ timeout: 10000 });

    // The "Trainer" preset (from bundled data) should be visible
    const trainerCard = page.locator('.gallery__card:has-text("Trainer")');
    await expect(trainerCard).toBeAttached();

    // No unhandled JS exceptions on the gallery page either
    expect(jsErrors).toHaveLength(0);

    // Console warning should have been emitted for the failed parse
    const persistenceWarnings = warnings.filter((w) =>
      w.includes("[persistence]"),
    );
    expect(persistenceWarnings.length).toBeGreaterThanOrEqual(1);
  });

  test("W-USER-17: corrupted localStorage entry is NOT silently rewritten", async ({
    page,
  }) => {
    // Seed corrupted JSON
    await seedCorruptedStorage(page);

    // Navigate to the gallery page (which reads and may write localStorage)
    const editorUrl = siteUrl("belt-editor/");
    await page.goto(editorUrl, { waitUntil: "load" });

    // Wait for the gallery to render
    const galleryCard = page.locator(".gallery__card");
    await expect(galleryCard.first()).toBeAttached({ timeout: 10000 });

    // Verify the corrupted entry is still in localStorage (not overwritten)
    const rawBelts = await page.evaluate(() =>
      localStorage.getItem("kanix.belts.v1"),
    );
    expect(rawBelts).toBe(CORRUPTED_JSON);
  });

  test("W-USER-17: load completes within 300ms performance budget", async ({
    page,
  }) => {
    // Seed corrupted JSON
    await seedCorruptedStorage(page);

    const editorUrl = siteUrl("belt-editor/");

    // Measure page load time
    const startTime = Date.now();
    await page.goto(editorUrl, { waitUntil: "load" });

    // Wait for gallery cards to appear (meaningful content rendered)
    const galleryCard = page.locator(".gallery__card");
    await expect(galleryCard.first()).toBeAttached({ timeout: 10000 });
    const elapsed = Date.now() - startTime;

    // Performance budget: load ≤300ms
    // Note: in CI this may be slower due to resource constraints;
    // the budget is a target for local/production environments.
    expect(elapsed).toBeLessThanOrEqual(300);
  });
});
