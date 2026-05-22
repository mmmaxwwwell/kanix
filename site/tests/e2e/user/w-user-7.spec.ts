/**
 * W-USER-7 — Share a Belt via URL (round-trip).
 *
 * Tests the share URL workflow: seed Modules + Belt, encode a share URL,
 * open it in a fresh browser context, verify the SharedConfigBanner prompt,
 * save to library, reload, and verify the belt persists.
 *
 * Edge cases: corrupted URL payload shows error banner; oversized payload
 * tested at encode level.
 *
 * Run with: npm run test:e2e -- --grep "W-USER-7"
 */
import { test, expect, type Page, type BrowserContext } from "@playwright/test";

const BASE = process.env.ASTRO_BASE ?? "/kanix/";

function siteUrl(route: string): string {
  const base = BASE.endsWith("/") ? BASE : `${BASE}/`;
  const rel = route.startsWith("/") ? route.slice(1) : route;
  return `${base}${rel}`;
}

/** Minimal valid HoleSpec for seed data. */
function h(name: string, x: number, y: number) {
  return { name, x, y, z: 0, normal: [0, 0, 1] as [number, number, number], boltSize: "M3" };
}

/** 9 bolt holes for a 3x3 grid (minimum required by schema). */
const PLATE_HOLES = [
  h("bolt_1_1", 0, 0), h("bolt_2_1", 10, 0), h("bolt_3_1", 20, 0),
  h("bolt_1_2", 0, 10), h("bolt_2_2", 10, 10), h("bolt_3_2", 20, 10),
  h("bolt_1_3", 0, 20), h("bolt_2_3", 10, 20), h("bolt_3_3", 20, 20),
];

/** 2 belt mount holes (minimum required by schema). */
const BELT_HOLES = [h("belt_1", 5, -5), h("belt_2", 15, -5)];

/** A minimal valid AttachmentPlacement. */
const DUMMY_PLACEMENT = {
  attachmentSlug: "attachment-loop",
  originCell: { row: 0, col: 0 },
  rotation: 0 as const,
};

/** Seed module for share tests. */
const SEED_MODULE = {
  id: "share-mod-a",
  name: "Share Module Alpha",
  mount: {
    kind: "plate" as const,
    slug: "plate-3x3-52x6.5",
    name: "Plate 3x3 52x6.5",
    grid: "3x3" as const,
    thickness: 6.5,
    beltWidth: 52 as const,
    scadFile: "scad/plate-3x3-52x6.5.scad",
    stlFile: "plate-3x3-52x6.5.stl",
    holes: PLATE_HOLES,
    beltMountHoles: BELT_HOLES,
  },
  attachments: [DUMMY_PLACEMENT],
};

/** Seed belt for share tests. */
const SEED_BELT = {
  slug: "share-test-belt",
  name: "Share Test Belt",
  width: 52,
  slots: [
    { kind: "single", moduleId: "share-mod-a", angleDeg: 90 },
  ],
};

/** Seed localStorage with module + belt in the given page. */
async function seedData(page: Page): Promise<void> {
  const url = siteUrl("belt-editor/");
  await page.goto(url, { waitUntil: "commit" });
  await page.evaluate(
    ([mod, belt]) => {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("kanix."))
        .forEach((k) => localStorage.removeItem(k));
      localStorage.setItem("kanix.modules.v1", JSON.stringify([mod]));
      localStorage.setItem("kanix.belts.v1", JSON.stringify([belt]));
    },
    [SEED_MODULE, SEED_BELT] as const,
  );
}

/**
 * Encode an ExportBundle in the browser using the same encode pipeline
 * (JSON → gzip → base64url) that the ShareLinkDialog uses.
 */
async function encodeShareUrl(page: Page, bundle: object): Promise<string> {
  return await page.evaluate(async (b) => {
    const json = JSON.stringify(b);
    const jsonBytes = new TextEncoder().encode(json);

    const cs = new CompressionStream("gzip");
    const writer = cs.writable.getWriter();
    const reader = cs.readable.getReader();
    writer.write(jsonBytes);
    writer.close();

    const chunks: Uint8Array[] = [];
    let totalLength = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      totalLength += value.byteLength;
    }

    const compressed = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
      compressed.set(chunk, offset);
      offset += chunk.byteLength;
    }

    let binary = "";
    for (let i = 0; i < compressed.length; i++) {
      binary += String.fromCharCode(compressed[i]);
    }
    const base64 = btoa(binary);
    return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }, bundle);
}

test.describe("W-USER-7 — Share a Belt via URL", () => {
  test.beforeEach(async ({ page }) => {
    // Patch showModal → show() to avoid headless Chromium hang
    await page.addInitScript(() => {
      const _show = HTMLDialogElement.prototype.show;
      HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
        if (!this.open) _show.call(this);
      };
    });
  });

  test("W-USER-7: share URL round-trip — encode, open in fresh context, save, persist", async ({
    page,
    browser,
  }) => {
    // Seed data in the original context
    await seedData(page);
    const editorUrl = siteUrl("belt-editor/");
    await page.goto(editorUrl, { waitUntil: "load" });

    // Wait for gallery to render with seeded data
    await expect(
      page.locator('.gallery__card-name:has-text("Share Test Belt")'),
    ).toBeAttached();

    // Encode the share bundle (same as what ShareLinkDialog does)
    const bundle = {
      schemaVersion: 1,
      modules: [SEED_MODULE],
      belts: [SEED_BELT],
    };
    const encoded = await encodeShareUrl(page, bundle);
    expect(encoded.length).toBeGreaterThan(0);

    // Build the share URL with ?config= param
    const shareUrl = `${editorUrl}?config=${encoded}`;

    // Step 2: Open in a fresh browser context (no localStorage)
    const freshContext: BrowserContext = await browser.newContext();
    const freshPage = freshContext.newPage();
    const fp = await freshPage;

    // Patch showModal in fresh context too
    await fp.addInitScript(() => {
      const _show = HTMLDialogElement.prototype.show;
      HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
        if (!this.open) _show.call(this);
      };
    });

    // Verify localStorage is empty initially
    await fp.goto(siteUrl("belt-editor/"), { waitUntil: "commit" });
    const initialLS = await fp.evaluate(() => {
      return Object.keys(localStorage).filter((k) => k.startsWith("kanix."));
    });
    expect(initialLS).toHaveLength(0);

    // Navigate to the share URL
    await fp.goto(shareUrl, { waitUntil: "load" });

    // SharedConfigBanner should appear with save prompt
    const banner = fp.locator('[data-testid="shared-config-banner-success"]');
    await expect(banner).toBeAttached({ timeout: 10000 });

    // Banner should mention the belt name
    const bannerText = await banner.textContent();
    expect(bannerText).toContain("Share Test Belt");

    // Save and Discard buttons should be present
    const saveBtn = fp.locator('[data-testid="shared-config-save-btn"]');
    const discardBtn = fp.locator('[data-testid="shared-config-discard-btn"]');
    await expect(saveBtn).toBeAttached();
    await expect(discardBtn).toBeAttached();

    // Step 3: Click Save
    await saveBtn.evaluate((el: HTMLElement) => el.click());
    await fp.waitForTimeout(500);

    // Banner should disappear after save
    await expect(banner).not.toBeAttached({ timeout: 5000 });

    // Verify localStorage now has the belt
    const savedBelts = await fp.evaluate(() => {
      const raw = localStorage.getItem("kanix.belts.v1");
      return raw ? JSON.parse(raw) : [];
    });
    expect(savedBelts.length).toBeGreaterThanOrEqual(1);
    const found = savedBelts.find((b: { slug: string }) => b.slug === "share-test-belt");
    expect(found).toBeTruthy();
    expect(found.name).toBe("Share Test Belt");

    // Verify module was saved too
    const savedModules = await fp.evaluate(() => {
      const raw = localStorage.getItem("kanix.modules.v1");
      return raw ? JSON.parse(raw) : [];
    });
    const foundMod = savedModules.find((m: { id: string }) => m.id === "share-mod-a");
    expect(foundMod).not.toBeNull();
    expect(foundMod.mount).toHaveProperty("kind");

    // Reload and verify belt persists in gallery
    await fp.goto(siteUrl("belt-editor/"), { waitUntil: "load" });
    await expect(
      fp.locator('.gallery__card-name:has-text("Share Test Belt")'),
    ).toBeAttached({ timeout: 10000 });

    // ?config= should have been cleared from URL after save
    const currentUrl = fp.url();
    expect(currentUrl).not.toContain("config=");

    await freshContext.close();
  });

  test("W-USER-7: corrupted share URL shows error banner with Clear button", async ({
    page,
  }) => {
    const editorUrl = siteUrl("belt-editor/");

    // Navigate with a corrupted config param (invalid base64)
    const corruptedUrl = `${editorUrl}?config=THIS_IS_NOT_VALID_GZIP_DATA_!!!`;
    await page.goto(corruptedUrl, { waitUntil: "load" });

    // Error banner should appear
    const errorBanner = page.locator('[data-testid="shared-config-banner-error"]');
    await expect(errorBanner).toBeAttached({ timeout: 10000 });

    // Should contain the corruption message
    const errorText = await errorBanner.textContent();
    expect(errorText).toContain("corrupted");

    // Clear button should be present
    const clearBtn = page.locator('[data-testid="shared-config-clear-btn"]');
    await expect(clearBtn).toBeAttached();

    // Click Clear — banner should disappear
    await clearBtn.evaluate((el: HTMLElement) => el.click());
    await page.waitForTimeout(500);
    await expect(errorBanner).not.toBeAttached({ timeout: 5000 });

    // URL should no longer have ?config=
    const currentUrl = page.url();
    expect(currentUrl).not.toContain("config=");
  });

  test("W-USER-7: discard button dismisses shared config without saving", async ({
    page,
    browser,
  }) => {
    // Seed data to get a valid encoded URL
    await seedData(page);
    const editorUrl = siteUrl("belt-editor/");
    await page.goto(editorUrl, { waitUntil: "load" });

    const bundle = {
      schemaVersion: 1,
      modules: [SEED_MODULE],
      belts: [SEED_BELT],
    };
    const encoded = await encodeShareUrl(page, bundle);
    const shareUrl = `${editorUrl}?config=${encoded}`;

    // Open in fresh context
    const freshContext: BrowserContext = await browser.newContext();
    const fp = await freshContext.newPage();

    await fp.addInitScript(() => {
      const _show = HTMLDialogElement.prototype.show;
      HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
        if (!this.open) _show.call(this);
      };
    });

    await fp.goto(shareUrl, { waitUntil: "load" });

    // Banner should appear
    const banner = fp.locator('[data-testid="shared-config-banner-success"]');
    await expect(banner).toBeAttached({ timeout: 10000 });

    // Click Discard
    const discardBtn = fp.locator('[data-testid="shared-config-discard-btn"]');
    await discardBtn.evaluate((el: HTMLElement) => el.click());
    await fp.waitForTimeout(500);

    // Banner should disappear
    await expect(banner).not.toBeAttached({ timeout: 5000 });

    // localStorage should NOT have the belt
    const savedBelts = await fp.evaluate(() => {
      const raw = localStorage.getItem("kanix.belts.v1");
      return raw ? JSON.parse(raw) : [];
    });
    const found = savedBelts.find((b: { slug: string }) => b.slug === "share-test-belt");
    expect(found).toBeFalsy();

    await freshContext.close();
  });
});
