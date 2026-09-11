const puppeteer = require("puppeteer");
const path = require("path");
const fs = require("fs");
const sharp = require("sharp");

// TODO: confirm vendor — generic 2"-wide custom tape repeat unit used as placeholder.
// Tape width:          2"
// Repeat unit length:  6" (one logo cycle along the roll)
// Bleed:               full-bleed top & bottom (no safe zone on tape edges)
// DPI:                 300
const TAPE = {
  widthIn: 6,
  heightIn: 2,
  dpi: 300,
  get widthPx() {
    return this.widthIn * this.dpi;
  },
  get heightPx() {
    return this.heightIn * this.dpi;
  },
};

const CSS_PPI = 96;
const SCALE = TAPE.dpi / CSS_PPI;
const viewportWidth = Math.round(TAPE.widthIn * CSS_PPI);
const viewportHeight = Math.round(TAPE.heightIn * CSS_PPI);

const TEMPLATES_DIR = path.join(__dirname, "templates");
const OUTPUT_DIR = path.join(__dirname, "output");

async function generate(page, templateFile, outputFile) {
  const htmlPath = path.join(TEMPLATES_DIR, templateFile);
  await page.goto(`file://${htmlPath}`, { waitUntil: "networkidle0" });

  const pngBuffer = await page.screenshot({
    type: "png",
    clip: { x: 0, y: 0, width: viewportWidth, height: viewportHeight },
  });

  const pngPath = path.join(OUTPUT_DIR, `${outputFile}.png`);
  await sharp(pngBuffer).png().toFile(pngPath);
  console.log(`Generated ${outputFile}.png (${TAPE.widthPx}x${TAPE.heightPx}px)`);

  // Preview tile: render 3 repeats so you can eyeball edge alignment without
  // ordering tape. Vendor only needs the single repeat unit above.
  const previewPath = path.join(OUTPUT_DIR, `${outputFile}-preview.png`);
  await sharp({
    create: {
      width: TAPE.widthPx * 3,
      height: TAPE.heightPx,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: pngBuffer, left: 0, top: 0 },
      { input: pngBuffer, left: TAPE.widthPx, top: 0 },
      { input: pngBuffer, left: TAPE.widthPx * 2, top: 0 },
    ])
    .png()
    .toFile(previewPath);
  console.log(`Generated ${outputFile}-preview.png (3 repeats)`);

  const tiffPath = path.join(OUTPUT_DIR, `${outputFile}.tiff`);
  await sharp(pngBuffer)
    .toColourspace("cmyk")
    .tiff({ compression: "lzw", xres: TAPE.dpi / 25.4, yres: TAPE.dpi / 25.4 })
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

  await generate(page, "repeat.html", "repeat");

  await browser.close();
  console.log(`\nDone. Files in ${OUTPUT_DIR}/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
