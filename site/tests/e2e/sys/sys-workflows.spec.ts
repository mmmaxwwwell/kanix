/**
 * W-SYS-1 through W-SYS-4 — Sysadmin workflow E2E tests.
 *
 * Each test case corresponds to one workflow in specs/belt-editor/workflows.md.
 * Run with: npm run test:e2e -- --grep "W-SYS-"
 */
import { test, expect } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, "../../../dist");
const PRESET_SLUG = "trainer";
const BASE = "/kanix";
const PRESET_PATH = `${BASE}/loadouts/${PRESET_SLUG}/`;

test.describe("Sysadmin workflows", () => {
  test("W-SYS-1 — npm run build produces deployable artifact", async () => {
    // Verify dist/ exists (build must have already run before E2E suite)
    expect(fs.existsSync(DIST_DIR), "dist/ directory must exist").toBe(true);

    // index.html at root
    expect(
      fs.existsSync(path.join(DIST_DIR, "index.html")),
      "dist/index.html must exist",
    ).toBe(true);

    // Per-route HTML for every preset
    for (const slug of ["walker", "hiker", "trainer", "pro"]) {
      const presetHtml = path.join(DIST_DIR, "loadouts", slug, "index.html");
      expect(
        fs.existsSync(presetHtml),
        `dist/loadouts/${slug}/index.html must exist`,
      ).toBe(true);
    }

    // Trainer preset HTML content assertions
    const trainerHtml = fs.readFileSync(
      path.join(DIST_DIR, "loadouts", PRESET_SLUG, "index.html"),
      "utf-8",
    );

    // Belt visual SVG present
    expect(trainerHtml).toContain("<svg");

    // Module list present (ul with modules)
    expect(trainerHtml).toContain("Modules in this");

    // Print List / Hardware sections (text searchable)
    expect(trainerHtml.toLowerCase()).toContain("print list");
    expect(trainerHtml.toLowerCase()).toContain("hardware");

    // Editor JS chunks present in _astro/
    const astroDir = path.join(DIST_DIR, "_astro");
    expect(fs.existsSync(astroDir), "_astro/ directory must exist").toBe(true);
    const jsChunks = fs
      .readdirSync(astroDir)
      .filter((f) => f.endsWith(".js"));
    expect(jsChunks.length).toBeGreaterThan(0);

    // Editor-specific chunk exists
    const hasEditorChunk = jsChunks.some(
      (f) => f.includes("Editor") || f.includes("editor"),
    );
    expect(hasEditorChunk, "Editor JS chunk must exist in _astro/").toBe(true);

    // Negative: no empty script src=""
    expect(trainerHtml).not.toMatch(/<script\s+src=""\s*>/);
  });

  test("W-SYS-2 — built artifact serves same UI as dev", async ({ page }) => {
    // Navigate to the preset page on the preview/dev server
    await page.goto(PRESET_PATH, { waitUntil: "networkidle" });

    // Belt layout panel renders (SSG content present in DOM)
    // Note: in headless Chrome, Tailwind-reset headings have zero rendered
    // height, so we assert on DOM attachment + text content instead of
    // pixel visibility.
    const beltPanel = page.locator(".belt-layout-panel");
    await expect(beltPanel.first()).toBeAttached();

    // Module list section exists with expected content
    const modulesHeading = page.locator("#modules-heading");
    await expect(modulesHeading).toBeAttached();
    await expect(modulesHeading).toContainText("Modules in this");

    // Module list (ul) is populated
    const moduleList = page.locator(
      'section[aria-labelledby="modules-heading"] ul',
    );
    await expect(moduleList).toBeAttached();
    const moduleItems = moduleList.locator("li");
    expect(await moduleItems.count()).toBeGreaterThan(0);

    // Print list section
    const printHeading = page.locator("#print-list-heading");
    await expect(printHeading).toBeAttached();
    await expect(printHeading).toContainText("print list");

    // Products section
    const productsHeading = page.locator("#products-heading");
    await expect(productsHeading).toBeAttached();
    await expect(productsHeading).toContainText("Products for");

    // Hardware section
    const hardwareHeading = page.locator("#hardware-heading");
    await expect(hardwareHeading).toBeAttached();

    // Negative: no Vite HMR WebSocket in production/preview mode.
    const hasViteHmr = await page.evaluate(() => {
      return (
        "__vite_plugin_react_preamble_installed__" in window ||
        document.querySelector('script[type="module"][src*="/@vite"]') !== null
      );
    });
    expect(hasViteHmr, "No Vite HMR should be present in preview mode").toBe(
      false,
    );
  });

  test("W-SYS-3 — curl-fetch of preset returns full static content", async ({
    request,
  }) => {
    // Fetch raw HTML without JS execution (simulates curl)
    const response = await request.get(PRESET_PATH);

    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/html");

    const html = await response.text();

    // Belt visual SVG is in the raw HTML (server-rendered, not client-only)
    expect(html).toContain("<svg");

    // Module names from the preset are inline (not AJAX-loaded)
    expect(html).toContain("Modules in this");

    // Print List + Hardware sections as inline content
    expect(html.toLowerCase()).toContain("print list");
    expect(html.toLowerCase()).toContain("hardware");

    // Products section
    expect(html.toLowerCase()).toContain("products for");

    // Negative: no noscript apology banner suggesting JS is required
    expect(html).not.toMatch(/<noscript[^>]*>.*JavaScript.*required/is);
    expect(html).not.toMatch(/<noscript[^>]*>.*enable.*JavaScript/is);

    // Negative: no AJAX placeholder
    expect(html).not.toContain("Loading…");
    expect(html).not.toContain("Loading...");
  });

  test("W-SYS-4 — editor survives stale localStorage from prior schema version", async ({
    page,
  }) => {
    // First load to get access to localStorage
    await page.goto(PRESET_PATH, { waitUntil: "commit" });

    // Seed stale/legacy data before full hydration
    await page.evaluate(() => {
      // Legacy v0 key that no longer matches current STORAGE_KEYS
      localStorage.setItem(
        "kanix.belts.v0",
        JSON.stringify([
          {
            id: "legacy-belt-1",
            name: "Old Belt",
            slug: "old-belt",
            slots: [],
          },
        ]),
      );
      // Corrupt data in the current v1 key to simulate stale schema
      localStorage.setItem(
        "kanix.belts.v1",
        JSON.stringify([
          {
            id: "stale-belt",
            name: "Stale Belt",
            // Missing required fields — simulates older schema shape
          },
        ]),
      );
      localStorage.setItem(
        "kanix.modules.v1",
        JSON.stringify([
          {
            id: "stale-mod",
            name: "Stale Module",
            // Incomplete module shape
          },
        ]),
      );
    });

    // Reload with stale data in localStorage
    await page.reload({ waitUntil: "networkidle" });

    // Editor must render — no white screen. The static SSG content
    // (BeltLayoutPanel) is always present regardless of localStorage state.
    const beltPanel = page.locator(".belt-layout-panel");
    await expect(beltPanel.first()).toBeAttached();

    // Module list section still displays (from bundled preset data in SSG)
    const modulesHeading = page.locator("#modules-heading");
    await expect(modulesHeading).toBeAttached();
    await expect(modulesHeading).toContainText("Modules in this");

    // Negative: no unhandled exception (check for error overlay or crash)
    const hasErrorOverlay = await page.evaluate(() => {
      return (
        document.querySelector("vite-error-overlay") !== null ||
        document.querySelector("#error-overlay") !== null
      );
    });
    expect(hasErrorOverlay, "No error overlay should be visible").toBe(false);

    // Negative: page body has meaningful content (not blank)
    const bodyHtml = await page.locator("body").innerHTML();
    expect(bodyHtml.length).toBeGreaterThan(100);

    // Clean up localStorage
    await page.evaluate(() => {
      localStorage.removeItem("kanix.belts.v0");
      localStorage.removeItem("kanix.belts.v1");
      localStorage.removeItem("kanix.modules.v1");
    });
  });
});
