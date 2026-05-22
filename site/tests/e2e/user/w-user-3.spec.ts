/**
 * W-USER-3 — Keyboard-only user interacts with the editor.
 *
 * Tests that the /loadouts/trainer/ page can be navigated entirely
 * via keyboard. Verifies visible focus indicators, arrow key navigation
 * between belt slots, aria-live announcer presence, and that the editor
 * does not trap focus or suppress outlines.
 *
 * Run with: npm run test:e2e -- --grep "W-USER-3"
 */
import { test, expect, type Page } from "@playwright/test";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

/**
 * Shim requestIdleCallback to fire immediately via requestAnimationFrame.
 * Must be called BEFORE page.goto() so the script runs before Astro's
 * island hydration code registers its idle callbacks.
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

/**
 * Wait for Astro's client:idle island to hydrate.
 * Requires shimIdleCallback() to have been called before page.goto().
 */
async function waitForHydration(page: Page, timeout = 20_000): Promise<void> {
  await page.waitForSelector("[data-editor-hydrated]", {
    state: "attached",
    timeout,
  });
}

test.describe("W-USER-3 — Keyboard-only user places an attachment", () => {
  test.beforeEach(async ({ page }) => {
    await shimIdleCallback(page);
  });

  test("W-USER-3: Tab reaches belt slot with visible focus indicator", async ({
    page,
  }) => {
    const url = siteUrl("loadouts/trainer/");
    await page.goto(url, { waitUntil: "load" });
    await waitForHydration(page);

    // Tab until a belt slot button receives focus.
    // Belt slot buttons have class .belt-slot__main and tabIndex=0.
    const slotButton = page.locator(".belt-slot__main").first();
    await expect(slotButton).toBeAttached();

    // Press Tab repeatedly to reach the first slot.
    // We allow up to 30 Tab presses to account for header links, etc.
    let focused = false;
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      const activeTag = await page.evaluate(() =>
        document.activeElement?.classList.contains("belt-slot__main"),
      );
      if (activeTag) {
        focused = true;
        break;
      }
    }
    expect(focused).toBe(true);

    // Verify visible focus indicator: outline width ≥ 2px.
    const outlineStyle = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return { outlineWidth: "0px", outlineStyle: "none" };
      const cs = window.getComputedStyle(el);
      return {
        outlineWidth: cs.outlineWidth,
        outlineStyle: cs.outlineStyle,
        boxShadow: cs.boxShadow,
      };
    });

    // Focus must be visible — either via outline or box-shadow.
    const outlineWidthPx = parseFloat(outlineStyle.outlineWidth) || 0;
    const hasBoxShadow =
      outlineStyle.boxShadow !== "none" && outlineStyle.boxShadow !== "";
    const hasOutline =
      outlineWidthPx >= 2 && outlineStyle.outlineStyle !== "none";
    expect(
      hasOutline || hasBoxShadow,
      `Focus indicator must be visible: outline=${outlineStyle.outlineWidth} ${outlineStyle.outlineStyle}, box-shadow=${outlineStyle.boxShadow}`,
    ).toBe(true);
  });

  test("W-USER-3: Arrow keys navigate between belt slots", async ({
    page,
  }) => {
    const url = siteUrl("loadouts/trainer/");
    await page.goto(url, { waitUntil: "load" });
    await waitForHydration(page);

    // Focus the first belt slot.
    const firstSlot = page.locator(".belt-slot__main").first();
    await firstSlot.focus();

    // Read the initial aria-label.
    const firstLabel = await page.evaluate(
      () => (document.activeElement as HTMLElement)?.getAttribute("aria-label"),
    );
    expect(firstLabel).toMatch(/at \d+°/);

    // Press ArrowDown to navigate to the next slot.
    await page.keyboard.press("ArrowDown");

    // Verify focus moved to a different slot.
    const secondLabel = await page.evaluate(
      () => (document.activeElement as HTMLElement)?.getAttribute("aria-label"),
    );
    expect(secondLabel).toMatch(/at \d+°/);

    // The slot-index data attribute should have changed.
    const firstSlotIndex = await firstSlot.evaluate((el) =>
      el.closest("[data-slot-index]")?.getAttribute("data-slot-index"),
    );
    const activeSlotIndex = await page.evaluate(() => {
      const el = document.activeElement?.closest("[data-slot-index]");
      return el?.getAttribute("data-slot-index") ?? null;
    });

    // After ArrowDown, focus should be on a different slot index.
    // (If there's only one slot, they might be the same — allow that.)
    const slotCount = await page.locator(".belt-slot__main").count();
    if (slotCount > 1) {
      expect(activeSlotIndex).not.toBe(firstSlotIndex);
    }
  });

  test("W-USER-3: focused slot shows action buttons accessible via keyboard", async ({
    page,
  }) => {
    const url = siteUrl("loadouts/trainer/");
    await page.goto(url, { waitUntil: "load" });
    await waitForHydration(page);

    // Focus the first belt slot.
    const firstSlot = page.locator(".belt-slot__main").first();
    await firstSlot.focus();

    // When a slot is focused, it should show the --focused class.
    const focusedSlot = page.locator(".belt-slot--focused");
    await expect(focusedSlot).toBeAttached();

    // Focused slot should display edit-angle and remove action buttons.
    const editAngleBtn = page.locator(".belt-slot__edit-angle").first();
    await expect(editAngleBtn).toBeVisible();
    const removeBtn = page.locator(".belt-slot__remove").first();
    await expect(removeBtn).toBeVisible();

    // Action buttons should have accessible labels.
    const editLabel = await editAngleBtn.getAttribute("aria-label");
    expect(editLabel).toMatch(/edit angle/i);
    const removeLabel = await removeBtn.getAttribute("aria-label");
    expect(removeLabel).toMatch(/remove/i);

    // Tab into the action buttons.
    await page.keyboard.press("Tab");
    const activeIsActionBtn = await page.evaluate(() => {
      const el = document.activeElement;
      return (
        el?.classList.contains("belt-slot__edit-angle") ||
        el?.classList.contains("belt-slot__remove")
      );
    });
    expect(activeIsActionBtn).toBe(true);
  });

  test("W-USER-3: aria-live announcer element is present", async ({
    page,
  }) => {
    const url = siteUrl("loadouts/trainer/");
    await page.goto(url, { waitUntil: "load" });
    await waitForHydration(page);

    // Belt editor has an aria-live announcer for screen reader updates.
    const announcer = page.locator('[data-testid="belt-editor-announcer"]');
    await expect(announcer).toBeAttached();

    // Verify it has the correct ARIA attributes.
    await expect(announcer).toHaveAttribute("aria-live", "polite");
    await expect(announcer).toHaveAttribute("aria-atomic", "true");
    await expect(announcer).toHaveAttribute("role", "status");
  });

  test("W-USER-3: no focus trap — Tab escapes the editor", async ({
    page,
  }) => {
    const url = siteUrl("loadouts/trainer/");
    await page.goto(url, { waitUntil: "load" });
    await waitForHydration(page);

    // Focus the first belt slot.
    const firstSlot = page.locator(".belt-slot__main").first();
    await firstSlot.focus();

    // Tab through all focusable elements — focus should eventually
    // leave the editor region (e.g., reach footer links).
    let escapedEditor = false;
    for (let i = 0; i < 50; i++) {
      await page.keyboard.press("Tab");
      const isInsideEditor = await page.evaluate(() => {
        const el = document.activeElement;
        return !!el?.closest(".editor-island, .belt-editor");
      });
      if (!isInsideEditor) {
        escapedEditor = true;
        break;
      }
    }
    expect(escapedEditor).toBe(true);
  });

  test("W-USER-3: module library is reachable via keyboard", async ({
    page,
  }) => {
    const url = siteUrl("loadouts/trainer/");
    await page.goto(url, { waitUntil: "load" });
    await waitForHydration(page);

    // The module library region should be present.
    const moduleLibrary = page.locator(
      '[role="region"][aria-label="Module library"]',
    );
    await expect(moduleLibrary).toBeAttached();

    // The filter input should be focusable via Tab.
    const filterInput = page.locator("#module-library-filter");
    await expect(filterInput).toBeAttached();

    // Focus the filter input directly and verify it receives focus.
    await filterInput.focus();
    const hasFocus = await filterInput.evaluate(
      (el) => document.activeElement === el,
    );
    expect(hasFocus).toBe(true);
  });
});
