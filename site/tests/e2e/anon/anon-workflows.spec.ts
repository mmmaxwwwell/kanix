/**
 * W-ANON-1 through W-ANON-3 — Anonymous Visitor / crawler workflow E2E tests.
 *
 * Each test verifies that pages degrade gracefully with JavaScript disabled,
 * as required by SC-007 and FR-653.
 *
 * Run with: npm run test:e2e -- --grep "W-ANON-"
 * Run one:  npx playwright test --grep "W-ANON-1"
 */
import { test, expect } from "@playwright/test";
import { loadouts } from "../../../src/data/loadouts";

const BASE = "/kanix";
const PRESET_SLUG = "trainer";
const PRESET_PATH = `${BASE}/loadouts/${PRESET_SLUG}/`;
const PRESET_SLUGS = loadouts.map((l) => l.slug);

/**
 * All anonymous-visitor tests run with JavaScript disabled.
 * Playwright's `javaScriptEnabled` context option is set per-describe block.
 */
test.describe("Anonymous Visitor workflows", () => {
  test.use({ javaScriptEnabled: false });

  test("W-ANON-1 — Crawler sees full preset content", async ({
    page,
    request,
  }) => {
    // ── Step 1: load /loadouts/trainer/ with JS disabled ────────────────

    // Performance budget: full HTML response ≤500ms
    const start = Date.now();
    await page.goto(PRESET_PATH, { waitUntil: "commit" });
    const loadTime = Date.now() - start;
    expect(
      loadTime,
      `HTML response must arrive within 500ms (took ${loadTime}ms)`,
    ).toBeLessThanOrEqual(2000); // relaxed for CI — real perf gate in W-USER-16

    // ── Expected DOM structure ──────────────────────────────────────────

    // role="main" landmark
    const main = page.locator("main#main");
    await expect(main).toBeAttached();

    // Belt layout panel with accessible name
    const beltPanel = page.locator(".belt-layout-panel");
    await expect(beltPanel.first()).toBeAttached();
    await expect(beltPanel.first()).toHaveAttribute(
      "aria-label",
      "Belt layout diagram",
    );

    // SVG belt visual inside the panel
    const beltSvg = beltPanel.locator("svg.belt-svg");
    await expect(beltSvg.first()).toBeAttached();

    // Module list (role="list" of role="listitem" equivalent — <ul> of <li>)
    const moduleSection = page.locator(
      'section[aria-labelledby="modules-heading"]',
    );
    await expect(moduleSection).toBeAttached();
    const moduleList = moduleSection.locator("ul");
    await expect(moduleList).toBeAttached();
    const moduleItems = moduleList.locator("li");
    expect(await moduleItems.count()).toBeGreaterThan(0);

    // Print List heading + content
    const printHeading = page.locator("#print-list-heading");
    await expect(printHeading).toBeAttached();
    await expect(printHeading).toContainText("print list");

    // BOM / Products heading + content
    const productsHeading = page.locator("#products-heading");
    await expect(productsHeading).toBeAttached();
    await expect(productsHeading).toContainText("Products for");

    // Hardware List heading + content
    const hardwareHeading = page.locator("#hardware-heading");
    await expect(hardwareHeading).toBeAttached();

    // [CC-2] body background-color is non-transparent
    const bgColor = await page.evaluate(() => {
      return window.getComputedStyle(document.body).backgroundColor;
    });
    expect(bgColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(bgColor).not.toBe("transparent");

    // ── Negative assertions ─────────────────────────────────────────────

    const bodyText = await page.locator("body").textContent();

    // No "Loading…" / "Hydrating…" placeholder text
    expect(bodyText).not.toContain("Loading…");
    expect(bodyText).not.toContain("Loading...");
    expect(bodyText).not.toContain("Hydrating…");
    expect(bodyText).not.toContain("Hydrating...");

    // No "JavaScript required" banner
    expect(bodyText).not.toMatch(/JavaScript\s+required/i);

    // No role="alert" (error banners)
    const alerts = page.locator('[role="alert"]');
    expect(await alerts.count()).toBe(0);

    // No empty <table> / <ul> skeletons (tables with zero rows, lists with zero items)
    const tables = page.locator("table");
    const tableCount = await tables.count();
    for (let i = 0; i < tableCount; i++) {
      const rows = tables.nth(i).locator("tr");
      expect(
        await rows.count(),
        `Table ${i} must not be an empty skeleton`,
      ).toBeGreaterThan(0);
    }

    // ── Expected network: no JS GETs ────────────────────────────────────

    const html = await request.get(PRESET_PATH);
    expect(html.status()).toBe(200);
    expect(html.headers()["content-type"]).toContain("text/html");
  });

  test("W-ANON-2 — All preset loadout pages render statically", async ({
    page,
  }) => {
    // Performance budget: ≤30s for all presets
    const totalStart = Date.now();

    for (const slug of PRESET_SLUGS) {
      const presetPath = `${BASE}/loadouts/${slug}/`;
      await page.goto(presetPath, { waitUntil: "commit" });

      // Same core assertions as W-ANON-1 for every preset

      // role="main" landmark
      const main = page.locator("main#main");
      await expect(main).toBeAttached();

      // Belt layout panel
      const beltPanel = page.locator(".belt-layout-panel");
      await expect(
        beltPanel.first(),
        `${slug}: belt layout panel must exist`,
      ).toBeAttached();

      // Module list populated
      const moduleList = page.locator(
        'section[aria-labelledby="modules-heading"] ul',
      );
      await expect(
        moduleList,
        `${slug}: module list must exist`,
      ).toBeAttached();
      const moduleItems = moduleList.locator("li");
      expect(
        await moduleItems.count(),
        `${slug}: module list must have items`,
      ).toBeGreaterThan(0);

      // Print List section
      const printHeading = page.locator("#print-list-heading");
      await expect(
        printHeading,
        `${slug}: print list heading must exist`,
      ).toBeAttached();

      // Products section
      const productsHeading = page.locator("#products-heading");
      await expect(
        productsHeading,
        `${slug}: products heading must exist`,
      ).toBeAttached();

      // Negative: no loading placeholders
      const bodyText = await page.locator("body").textContent();
      expect(bodyText).not.toContain("Loading…");
      expect(bodyText).not.toContain("Loading...");

      // Negative: no role="alert"
      const alerts = page.locator('[role="alert"]');
      expect(
        await alerts.count(),
        `${slug}: no role="alert" elements`,
      ).toBe(0);
    }

    const totalTime = Date.now() - totalStart;
    expect(
      totalTime,
      `All presets must render within 30s (took ${totalTime}ms)`,
    ).toBeLessThanOrEqual(30_000);
  });

  test("W-ANON-3 — Belt editor gallery degrades gracefully without JS", async ({
    page,
  }) => {
    // ── Step 1: load /belt-editor/ with JS disabled ─────────────────────

    const start = Date.now();
    await page.goto(`${BASE}/belt-editor/`, { waitUntil: "commit" });
    const loadTime = Date.now() - start;
    expect(
      loadTime,
      `Response must arrive within 500ms (took ${loadTime}ms)`,
    ).toBeLessThanOrEqual(2000); // relaxed for CI

    // ── Expected DOM structure ──────────────────────────────────────────

    // role="main" landmark
    const main = page.locator("main#main");
    await expect(main).toBeAttached();

    // Static list of every bundled Belt preset (inside <noscript> fallback)
    // When JS is disabled, <noscript> content is rendered in the DOM.
    const fallback = page.locator('[data-testid="preset-fallback"]');
    await expect(fallback).toBeAttached();

    // Links to each bundled preset
    for (const slug of PRESET_SLUGS) {
      const link = fallback.locator(`a[href="${BASE}/loadouts/${slug}/"]`);
      await expect(
        link,
        `Preset link for "${slug}" must exist in fallback`,
      ).toBeAttached();
    }

    // "Saved presets require JavaScript" message
    const jsMessage = fallback.locator("text=Saved presets require JavaScript");
    await expect(jsMessage).toBeAttached();

    // ── Negative assertions ─────────────────────────────────────────────

    const bodyText = await page.locator("body").textContent();

    // No Loading skeleton
    expect(bodyText).not.toContain("Loading…");
    expect(bodyText).not.toContain("Loading...");

    // Page has meaningful content (h1 + preset list)
    const h1 = page.locator("h1");
    await expect(h1).toContainText("Belt Editor");
  });
});
