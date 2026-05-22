/**
 * W-AUTHOR-1 — Embed a read-only belt in another Astro page.
 * W-AUTHOR-2 — Verify embed mode HTML matches no-JS loadout page.
 *
 * Tests that BeltLayoutPanel renders correctly without a client:*
 * directive (pure SSG, zero editor JS), and that the resulting HTML
 * matches the loadout page's static portion.
 *
 * Run with: npm run test:e2e -- --grep "W-AUTHOR-"
 */
import { test, expect } from "@playwright/test";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

test.describe("W-AUTHOR-1 — read-only embed (no editor JS)", () => {
  test("W-AUTHOR-1: embed page renders belt visual — zero editor JS chunks fetched", async ({
    page,
  }) => {
    // Track all network requests to verify no editor JS is loaded
    const jsRequests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (url.endsWith(".js") || url.endsWith(".mjs")) {
        jsRequests.push(url);
      }
    });

    // Track console errors (exclude 404s for static assets like STL models)
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (text.includes("404") || text.includes("Failed to load resource")) return;
        consoleErrors.push(text);
      }
    });
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Navigate to the embed test page
    const embedUrl = siteUrl("test-embed/");
    await page.goto(embedUrl, { waitUntil: "networkidle" });

    // Belt layout panel should render (the main BeltLayoutPanel section)
    const beltPanel = page.locator(".belt-layout-panel");
    await expect(beltPanel).toBeAttached();

    // Module bubbles should render within the belt layout
    const bubbles = page.locator(".belt-bubble");
    await expect(bubbles.first()).toBeAttached();

    // Module rows (individual module entries) should render
    const rows = page.locator(".belt-row");
    await expect(rows.first()).toBeAttached();

    // ZERO requests for editor JS chunks.
    // Editor chunks contain "editor", "Editor", "dnd-kit", "preact/signals",
    // or similar. The embed page has no client:* directive, so no JS hydration.
    const editorJsChunks = jsRequests.filter((url) => {
      const filename = url.split("/").pop() ?? "";
      return (
        filename.includes("editor") ||
        filename.includes("Editor") ||
        filename.includes("dnd-kit") ||
        filename.includes("preact") ||
        filename.includes("signals") ||
        filename.includes("EditorIsland") ||
        filename.includes("BeltEditor")
      );
    });
    expect(
      editorJsChunks,
      `Expected zero editor JS chunks but got: ${editorJsChunks.join(", ")}`,
    ).toHaveLength(0);

    // Negative assertions: no editor toolbar, palette, or Save button
    await expect(page.locator(".editor-toolbar")).not.toBeAttached();
    await expect(page.locator(".module-palette")).not.toBeAttached();
    await expect(page.locator('button:has-text("Save")')).not.toBeAttached();

    // No console errors
    expect(consoleErrors).toHaveLength(0);
    expect(pageErrors).toHaveLength(0);
  });

  test("W-AUTHOR-1: embed page loads within 500ms performance budget", async ({
    page,
  }) => {
    const embedUrl = siteUrl("test-embed/");
    const startTime = Date.now();
    await page.goto(embedUrl, { waitUntil: "load" });
    await expect(page.locator(".belt-layout-panel")).toBeAttached({
      timeout: 5000,
    });
    const elapsed = Date.now() - startTime;
    expect(elapsed).toBeLessThanOrEqual(500);
  });
});

test.describe("W-AUTHOR-2 — embed HTML matches no-JS loadout page", () => {
  test("W-AUTHOR-2: belt layout HTML is identical between embed and loadout page (JS disabled)", async ({
    browser,
  }) => {
    // Use JS-disabled context to get the static HTML from both pages
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();

    // Fetch the embed page
    const embedUrl = siteUrl("test-embed/");
    const startEmbed = Date.now();
    await page.goto(embedUrl, { waitUntil: "load" });
    const embedElapsed = Date.now() - startEmbed;

    // Extract belt layout panel HTML from the embed page
    const embedBeltHtml = await page
      .locator(".belt-layout-panel")
      .innerHTML();

    // Fetch the loadout page
    const loadoutUrl = siteUrl("loadouts/trainer/");
    const startLoadout = Date.now();
    await page.goto(loadoutUrl, { waitUntil: "load" });
    const loadoutElapsed = Date.now() - startLoadout;

    // Extract belt layout panel HTML from the loadout page
    const loadoutBeltHtml = await page
      .locator(".belt-layout-panel")
      .innerHTML();

    // The belt visual + module list HTML should be byte-identical
    expect(embedBeltHtml).toBe(loadoutBeltHtml);

    // Performance budget: ≤500ms each fetch
    expect(embedElapsed).toBeLessThanOrEqual(500);
    expect(loadoutElapsed).toBeLessThanOrEqual(500);

    await context.close();
  });
});
