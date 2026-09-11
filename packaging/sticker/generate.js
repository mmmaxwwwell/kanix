const puppeteer = require("puppeteer");
const path = require("path");
const fs = require("fs");
const sharp = require("sharp");

// TODO: confirm vendor — StickerMule die-cut specs used as placeholder.
// Finished size:   3" x 3"
// Bleed:           0.125" per side
// With bleed:      3.25" x 3.25"
// DPI:             300
const STICKER = {
  widthIn: 3.25,
  heightIn: 3.25,
  dpi: 300,
  get widthPx() {
    return this.widthIn * this.dpi;
  },
  get heightPx() {
    return this.heightIn * this.dpi;
  },
};

const CSS_PPI = 96;
const SCALE = STICKER.dpi / CSS_PPI;
const viewportWidth = Math.round(STICKER.widthIn * CSS_PPI);
const viewportHeight = Math.round(STICKER.heightIn * CSS_PPI);

const TEMPLATES_DIR = path.join(__dirname, "templates");
const OUTPUT_DIR = path.join(__dirname, "output");

async function generateSticker(page, templateFile, outputFile) {
  const htmlPath = path.join(TEMPLATES_DIR, templateFile);
  await page.goto(`file://${htmlPath}`, { waitUntil: "networkidle0" });

  const pngBuffer = await page.screenshot({
    type: "png",
    omitBackground: true,
    clip: { x: 0, y: 0, width: viewportWidth, height: viewportHeight },
  });

  const pngPath = path.join(OUTPUT_DIR, `${outputFile}.png`);
  await sharp(pngBuffer).png().toFile(pngPath);
  console.log(
    `Generated ${outputFile}.png (${STICKER.widthPx}x${STICKER.heightPx}px)`,
  );

  const tiffPath = path.join(OUTPUT_DIR, `${outputFile}.tiff`);
  await sharp(pngBuffer)
    .toColourspace("cmyk")
    .tiff({
      compression: "lzw",
      xres: STICKER.dpi / 25.4,
      yres: STICKER.dpi / 25.4,
    })
    .toFile(tiffPath);
  console.log(`Generated ${outputFile}.tiff (CMYK)`);
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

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

  await generateSticker(page, "logo.html", "logo");

  await browser.close();
  console.log(`\nDone. Files in ${OUTPUT_DIR}/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
