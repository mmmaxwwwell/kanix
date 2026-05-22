/**
 * W-USER-13 — A11y conformance scan passes for editor.
 *
 * Tests FR-750..FR-756, SC-009: axe-core WCAG 2.1 AA scan on every editor
 * route. Zero serious/critical violations allowed.
 *
 * This wires the existing a11y scan (from T059's `test:a11y` script) into the
 * workflow-tagged E2E suite so `--grep W-USER-13` selects it.
 *
 * Run with: npm run test:e2e -- --grep "W-USER-13"
 */
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const LOADOUT_SLUGS = ["walker", "hiker", "trainer", "pro"] as const;

const EDITOR_ROUTES: { name: string; path: string }[] = [
  ...LOADOUT_SLUGS.map((slug) => ({
    name: `loadout/${slug}`,
    path: `/loadouts/${slug}/`,
  })),
  { name: "belt-editor", path: "/belt-editor/" },
  { name: "belt-editor/new", path: "/belt-editor/new/" },
];

test.describe("W-USER-13 — A11y conformance scan passes for editor", () => {
  for (const route of EDITOR_ROUTES) {
    test(`W-USER-13: axe-core scan — ${route.name}`, async ({ page }) => {
      await page.goto(route.path, { waitUntil: "networkidle" });

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();

      const serious = results.violations.filter(
        (v) => v.impact === "serious",
      );
      const critical = results.violations.filter(
        (v) => v.impact === "critical",
      );

      // Log moderate/minor for visibility (permitted per spec)
      const moderate = results.violations.filter(
        (v) => v.impact === "moderate" || v.impact === "minor",
      );
      if (moderate.length > 0) {
        const summary = moderate
          .map(
            (v) =>
              `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} instance(s))`,
          )
          .join("\n  ");
        console.log(
          `Moderate/minor a11y issues on ${route.path} (permitted):\n  ${summary}`,
        );
      }

      if (serious.length > 0 || critical.length > 0) {
        const summary = [...critical, ...serious]
          .map(
            (v) =>
              `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} instance(s))`,
          )
          .join("\n  ");
        expect
          .soft(
            critical.length,
            `Critical violations on ${route.path}:\n  ${summary}`,
          )
          .toBe(0);
        expect
          .soft(
            serious.length,
            `Serious violations on ${route.path}:\n  ${summary}`,
          )
          .toBe(0);
      }

      expect(
        critical.length,
        `Critical a11y violations on ${route.path}`,
      ).toBe(0);
      expect(serious.length, `Serious a11y violations on ${route.path}`).toBe(
        0,
      );
    });
  }
});
