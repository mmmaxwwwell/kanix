const puppeteer = require("puppeteer");
const path = require("path");
const fs = require("fs");
const sharp = require("sharp");
const QRCode = require("qrcode");

// TODO: confirm vendor — GotPrint landscape business card specs used as placeholder.
// Finished size: 3.5" x 2"
// Bleed:         0.05" per side (0.1" total per dimension)
// With bleed:    3.6" x 2.1"
// DPI:           300
// Pixels (with bleed): 1080 x 630
const CARD = {
  widthIn: 3.6,
  heightIn: 2.1,
  dpi: 300,
  get widthPx() {
    return this.widthIn * this.dpi;
  },
  get heightPx() {
    return this.heightIn * this.dpi;
  },
};

const CSS_PPI = 96;
const SCALE = CARD.dpi / CSS_PPI;
const viewportWidth = Math.round(CARD.widthIn * CSS_PPI);
const viewportHeight = Math.round(CARD.heightIn * CSS_PPI);

const ROOT = path.resolve(__dirname, "..", "..");
const TEMPLATES_DIR = path.join(__dirname, "templates");
const ASSETS_DIR = path.join(__dirname, "assets");
const OUTPUT_DIR = path.join(__dirname, "output");

// Extract the black logo bitmap from the repo's logo1.svg so the front
// template can reference a real file. logo1.svg is black artwork; the front
// CSS recolors it to amber with the same filter the site uses.
function syncLogoAsset() {
  const src = path.join(ROOT, "logo1.svg");
  const dst = path.join(ASSETS_DIR, "logo-black.png");
  const svg = fs.readFileSync(src, "utf8");
  const m = svg.match(/base64,([A-Za-z0-9+/=]+)/);
  if (!m) {
    throw new Error(`No embedded image found in ${src}`);
  }
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  fs.writeFileSync(dst, Buffer.from(m[1], "base64"));
  console.log(`Synced assets/logo-black.png from ${path.relative(ROOT, src)}`);
}

async function generateCard(page, templateFile, outputFile, beforeScreenshot) {
  const htmlPath = path.join(TEMPLATES_DIR, templateFile);
  await page.goto(`file://${htmlPath}`, { waitUntil: "networkidle0" });
  if (beforeScreenshot) {
    await beforeScreenshot(page);
  }
  const pngBuffer = await page.screenshot({
    type: "png",
    clip: { x: 0, y: 0, width: viewportWidth, height: viewportHeight },
  });

  const pngPath = path.join(OUTPUT_DIR, `${outputFile}.png`);
  await sharp(pngBuffer).png().toFile(pngPath);
  console.log(`Generated ${outputFile}.png (${CARD.widthPx}x${CARD.heightPx}px)`);

  const tiffPath = path.join(OUTPUT_DIR, `${outputFile}.tiff`);
  await sharp(pngBuffer)
    .toColourspace("cmyk")
    .tiff({ compression: "lzw", xres: CARD.dpi / 25.4, yres: CARD.dpi / 25.4 })
    .toFile(tiffPath);
  console.log(
    `Generated ${outputFile}.tiff (${CARD.widthPx}x${CARD.heightPx}px @ ${CARD.dpi} DPI, CMYK)`,
  );
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  syncLogoAsset();

  const launchOptions = {};
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    launchOptions.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  const browser = await puppeteer.launch(launchOptions);
  const page = await browser.newPage();
  await page.setViewport({
    width: viewportWidth,
    height: viewportHeight,
    deviceScaleFactor: SCALE,
  });

  // GitHub Pages site (astro.config.mjs: site + base). Inverted (white
  // modules on transparent) so it sits borderless on the black card; High
  // error-correction keeps it scannable despite the inversion.
  const qrDataUrl = await QRCode.toDataURL("https://mmmaxwwwell.github.io/kanix/", {
    margin: 0,
    width: 512,
    errorCorrectionLevel: "H",
    color: { dark: "#ffffffff", light: "#00000000" },
  });

  await generateCard(page, "front.html", "front");
  await generateCard(page, "back.html", "back", async (p) => {
    await p.evaluate((src) => {
      const el = document.getElementById("qr-img");
      if (el) el.src = src;
    }, qrDataUrl);
  });

  await browser.close();
  console.log(`\nDone. Files in ${OUTPUT_DIR}/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
