const puppeteer = require("puppeteer");
const path = require("path");
const fs = require("fs");
const sharp = require("sharp");

// Black-and-white laser engraving artwork for a carabiner.
//
// Unlike the sticker/card pipelines (which target CMYK print), a diode/CO2
// laser wants pure black-on-white: black = burn, white = leave the material
// alone. So we emit:
//   1. logo.pdf  — vector-text + embedded logo, sized 1:1 to the engrave area.
//                  This is the deliverable you hand to whoever runs the laser.
//   2. logo.png  — high-DPI flattened raster of the same, for previewing and
//                  for laser software that imports raster (LightBurn etc.).
//   3. logo-engrave.png — the PNG thresholded to pure 1-bit black/white, the
//                  cleanest input for raster engraving (no anti-aliased grays).
//
// The "KANIX" wordmark uses system-ui @ weight 800 to match the website
// header (Tailwind `font-extrabold`). The icon is extracted from the repo's
// logo1.svg, which is black artwork (the site recolors it to amber at runtime).

// Engraving area. A typical carabiner spine is long and narrow; tweak to fit
// your hardware, then keep templates/logo.html's html/body size in sync.
const CARABINER = {
  widthIn: 2.0,
  heightIn: 0.6,
  dpi: 600, // lasers like high DPI; 600 is plenty for small engraves
  get widthPx() {
    return Math.round(this.widthIn * this.dpi);
  },
  get heightPx() {
    return Math.round(this.heightIn * this.dpi);
  },
};

const CSS_PPI = 96;
const SCALE = CARABINER.dpi / CSS_PPI;
const viewportWidth = Math.round(CARABINER.widthIn * CSS_PPI);
const viewportHeight = Math.round(CARABINER.heightIn * CSS_PPI);

const ROOT = path.resolve(__dirname, "..", "..");
const TEMPLATES_DIR = path.join(__dirname, "templates");
const ASSETS_DIR = path.join(__dirname, "assets");
const OUTPUT_DIR = path.join(__dirname, "output");

// Extract the black logo bitmap from the repo's logo1.svg so the package is
// self-contained and reproducible (re-run any time the source logo changes).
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

  const htmlPath = path.join(TEMPLATES_DIR, "logo.html");

  // Two variants from the same template: with the ™ mark and without
  // (the template drops the mark when loaded with ?notm).
  const VARIANTS = [
    { suffix: "", query: "", label: "with ™" },
    { suffix: "-notm", query: "?notm", label: "no ™" },
  ];

  for (const v of VARIANTS) {
    await page.goto(`file://${htmlPath}${v.query}`, {
      waitUntil: "networkidle0",
    });

    // 1. PDF — sized exactly to the engraving area so it prints 1:1.
    const pdfPath = path.join(OUTPUT_DIR, `logo${v.suffix}.pdf`);
    await page.pdf({
      path: pdfPath,
      width: `${CARABINER.widthIn}in`,
      height: `${CARABINER.heightIn}in`,
      printBackground: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    console.log(
      `Generated logo${v.suffix}.pdf (${CARABINER.widthIn}in x ${CARABINER.heightIn}in, ${v.label})`,
    );

    // 2. High-DPI grayscale-friendly raster preview.
    const pngBuffer = await page.screenshot({
      type: "png",
      clip: { x: 0, y: 0, width: viewportWidth, height: viewportHeight },
    });
    const pngPath = path.join(OUTPUT_DIR, `logo${v.suffix}.png`);
    await sharp(pngBuffer).png().toFile(pngPath);
    console.log(
      `Generated logo${v.suffix}.png (${CARABINER.widthPx}x${CARABINER.heightPx}px, ${v.label})`,
    );

    // 3. Pure 1-bit black/white for raster engraving — threshold removes the
    //    anti-aliased grays so the laser fires cleanly on black only.
    const engravePath = path.join(OUTPUT_DIR, `logo${v.suffix}-engrave.png`);
    await sharp(pngBuffer)
      .flatten({ background: "#ffffff" })
      .grayscale()
      .threshold(160) // <160 -> black, else white; tune for stroke weight
      .toColourspace("b-w")
      .png()
      .toFile(engravePath);
    console.log(`Generated logo${v.suffix}-engrave.png (1-bit black/white, ${v.label})`);
  }

  await browser.close();
  console.log(`\nDone. Files in ${path.relative(ROOT, OUTPUT_DIR)}/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
