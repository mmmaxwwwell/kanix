/**
 * SC-009 — axe-core accessibility scan (WCAG 2.1 AA) per W-DEV-5.
 * Scans every editor route: preset loadouts, belt-editor, belt-editor/new.
 * CI gate: 0 serious + 0 critical violations.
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

for (const route of EDITOR_ROUTES) {
  test(`@a11y axe-core scan — ${route.name}`, async ({ page }) => {
    await page.goto(route.path, { waitUntil: "networkidle" });

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();

    const serious = results.violations.filter((v) => v.impact === "serious");
    const critical = results.violations.filter((v) => v.impact === "critical");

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

    expect(critical.length, `Critical a11y violations on ${route.path}`).toBe(
      0,
    );
    expect(serious.length, `Serious a11y violations on ${route.path}`).toBe(0);
  });
}
