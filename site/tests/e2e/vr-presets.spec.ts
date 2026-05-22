/**
 * T090 — Visual-regression smoke test for preset belt pages.
 *
 * Loads every loadout preset page with JS disabled (so the static
 * BeltLayoutPanel stays visible — EditorIsland hides it after
 * hydration), takes a viewport screenshot, and compares against
 * baselines. Flags pixel diffs >5%.
 *
 * Run with: npx playwright test --grep "T090"
 */
import { test, expect } from "@playwright/test";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

const PRESETS = ["walker", "hiker", "trainer", "pro"] as const;

test.describe("T090 Visual Regression — preset belt pages", () => {
  for (const preset of PRESETS) {
    test(`T090 VR — /loadouts/${preset}/ SSG (no JS)`, async ({
      browser,
    }) => {
      // Disable JavaScript so the static BeltLayoutPanel stays visible.
      const ctx = await browser.newContext({ javaScriptEnabled: false });
      const page = await ctx.newPage();

      await page.goto(siteUrl(`loadouts/${preset}/`), {
        waitUntil: "load",
      });

      // Wait for content to be attached (h1 may be below fixed nav)
      await page.locator("h1").first().waitFor({ state: "attached", timeout: 10_000 });

      // Viewport screenshot — stable because no JS runs and animations
      // are disabled via the option below.
      await expect(page).toHaveScreenshot(
        `preset-${preset}-ssg.png`,
        {
          maxDiffPixelRatio: 0.05,
          animations: "disabled",
          timeout: 15_000,
        },
      );

      await ctx.close();
    });
  }
});
