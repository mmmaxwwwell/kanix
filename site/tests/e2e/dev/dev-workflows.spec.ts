/**
 * W-DEV-2 through W-DEV-8 — Developer workflow E2E tests.
 *
 * Each test case corresponds to one workflow in specs/belt-editor/workflows.md.
 * Run with: npm run test:e2e -- --grep "W-DEV-"
 * Run one:  npx playwright test --grep "W-DEV-3"
 */
import { test, expect } from "@playwright/test";
import { execSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITE_DIR = path.resolve(__dirname, "../../..");

test.describe("Developer workflows", () => {
  test("W-DEV-2 — unit tests run and pass", async () => {
    // W-DEV-2: `npm run test:unit` exits 0 with zero failures.
    // Performance budget: ≤30s.
    const result = execSync("npm run test:unit", {
      cwd: SITE_DIR,
      encoding: "utf-8",
      timeout: 60_000,
      stdio: ["pipe", "pipe", "pipe"],
    });

    // Vitest should report passing tests
    expect(result).not.toContain("FAIL");
  });

  test("W-DEV-3 — SCAD round-trip test passes", async () => {
    // W-DEV-3: SC-003 round-trip alignment test.
    // Runs vitest on the integration test that compares snap.ts vs OpenSCAD.
    // Requires OpenSCAD on PATH (from nix develop).
    // Performance budget: ≤2 minutes.
    const result = execSync(
      "npx vitest run test/integration/scad-round-trip.test.ts --reporter=verbose",
      {
        cwd: SITE_DIR,
        encoding: "utf-8",
        timeout: 150_000,
        stdio: ["pipe", "pipe", "pipe"],
      },
    );

    expect(result).not.toContain("FAIL");
  });

  test("W-DEV-4 — bundle size budget enforced locally", async () => {
    // W-DEV-4: SC-013 size-limit check.
    // Precondition: `npm run build` must have already run (dist/ exists).
    const distDir = path.join(SITE_DIR, "dist");
    if (!fs.existsSync(distDir)) {
      test.skip(
        !fs.existsSync(distDir),
        "dist/ not found — run npm run build first",
      );
      return;
    }

    const result = execSync("npm run size-check", {
      cwd: SITE_DIR,
      encoding: "utf-8",
      timeout: 30_000,
      stdio: ["pipe", "pipe", "pipe"],
    });

    // size-limit exits 0 when all entries are within budget
    expect(result).toBeDefined();
  });

  test("W-DEV-5 — a11y scan passes locally", async ({ page }) => {
    // W-DEV-5: SC-009 axe-core scan on an editor route.
    // Reports 0 serious + 0 critical WCAG 2.1 AA violations.
    const response = await page.goto("/loadouts/trainer/", {
      waitUntil: "networkidle",
    });
    expect(response?.status(), "Page must load successfully").toBe(200);

    // Verify the page actually has editor content (not an error page)
    const beltPanel = page.locator(".belt-layout-panel");
    await expect(beltPanel.first()).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();

    const serious = results.violations.filter((v) => v.impact === "serious");
    const critical = results.violations.filter(
      (v) => v.impact === "critical",
    );

    if (serious.length > 0 || critical.length > 0) {
      const summary = [...critical, ...serious]
        .map(
          (v) =>
            `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} instance(s))`,
        )
        .join("\n  ");
      expect(
        critical.length,
        `Critical a11y violations:\n  ${summary}`,
      ).toBe(0);
      expect(
        serious.length,
        `Serious a11y violations:\n  ${summary}`,
      ).toBe(0);
    }

    expect(critical.length).toBe(0);
    expect(serious.length).toBe(0);
  });

  test("W-DEV-6 — hole extractor produces JSON for every model", async () => {
    // W-DEV-6: FR-200..FR-204, SC-002.
    // Verifies that every registered model has a non-empty .holes.json.
    const result = execSync("bash scripts/verify-holes.sh", {
      cwd: SITE_DIR,
      encoding: "utf-8",
      timeout: 30_000,
      stdio: ["pipe", "pipe", "pipe"],
    });

    // Script prints "OK: verified N model(s)" on success
    expect(result).toContain("OK:");
    expect(result).toContain("verified");
  });

  test("W-DEV-7 — editor hydrates without console errors", async ({
    page,
  }) => {
    // W-DEV-7: FR-651, [CC-1].
    // Open /loadouts/trainer/, wait 3s post-load, assert 0 console errors
    // and 0 console warnings.
    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      } else if (msg.type() === "warning") {
        consoleWarnings.push(msg.text());
      }
    });

    await page.goto("/loadouts/trainer/", { waitUntil: "networkidle" });

    // Wait 3s post-load for any deferred hydration errors
    await page.waitForTimeout(3000);

    // Editor toolbar/belt panel should be interactive
    const beltPanel = page.locator(".belt-layout-panel");
    await expect(beltPanel.first()).toBeVisible();

    expect(
      consoleErrors,
      `Console errors during hydration:\n  ${consoleErrors.join("\n  ")}`,
    ).toHaveLength(0);
    expect(
      consoleWarnings,
      `Console warnings during hydration:\n  ${consoleWarnings.join("\n  ")}`,
    ).toHaveLength(0);
  });

  test("W-DEV-8 — pre-PR gate passes", async () => {
    // W-DEV-8: plan.md Pre-PR gate.
    // Runs typecheck → lint → test:unit → ... → size-check in sequence.
    // The `pre-pr` script is authored by T086; skip if not yet available.
    const pkgJson = JSON.parse(
      fs.readFileSync(path.join(SITE_DIR, "package.json"), "utf-8"),
    );

    if (!pkgJson.scripts?.["pre-pr"]) {
      test.skip(true, "npm run pre-pr not yet defined (T086)");
      return;
    }

    const result = execSync("npm run pre-pr", {
      cwd: SITE_DIR,
      encoding: "utf-8",
      timeout: 600_000,
      stdio: ["pipe", "pipe", "pipe"],
    });

    expect(result).toContain("PASS");
  });
});
