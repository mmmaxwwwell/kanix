# packaging

Generators for Kanix-branded physical assets. One directory per asset, each
with its own `flake.nix` so they can evolve independently without dragging the
whole pipeline along.

## Layout

| Dir                 | Output                                  | Stack                                |
|---------------------|------------------------------------------|--------------------------------------|
| `business-card/`    | PNG + CMYK TIFF, 300 DPI, with bleed     | Puppeteer + sharp (toots pattern)    |
| `sticker/`          | PNG + CMYK TIFF, transparent background  | Puppeteer + sharp                    |
| `tape/`             | Repeat-unit PNG + CMYK TIFF + 3× preview | Puppeteer + sharp                    |
| `box/`              | SVG for Atomstack A40 Pro v2 / LightBurn | Node + watchexec + livereload        |
| `carabiner/`        | B&W laser PDF + PNG + 1-bit engrave PNG  | Puppeteer + sharp                    |
| `leash-jigs/`       | Printable hole-punch jig STLs + per-product build sheets | Node + OpenSCAD (reads `site/src/lib/strap/`) |

The raster pipelines all follow the same pattern lifted from
[toots-therapy-card-generator](https://github.com/mmmaxwwwell/toots-therapy-card-generator):
hand-author HTML/CSS for the card face, screenshot it with Puppeteer at vendor
DPI, convert to CMYK TIFF with sharp.

The box pipeline is different — laser cutters consume vector SVG with stroke
color encoding layers (red = cut, blue = score, black = engrave), not raster.

The carabiner pipeline targets a raster *engrave* (not a vector cut): solid
black-on-white where black = burned, white = bare metal. It screenshots the
HTML at high DPI and also emits a thresholded 1-bit PNG so the laser fires
cleanly with no anti-aliased grays. The PDF is sized 1:1 to the engrave area.

## Quick start

```bash
# Pick an asset and enter its dev shell
cd packaging/business-card
nix develop
npm install
npm run generate
# outputs in ./output/
```

## Build everything

```bash
cd packaging
./build-all.sh
```

This iterates every asset directory, runs `nix develop --command npm install`
if needed, then `npm run generate`. Each asset's output lands in its own
`output/` subdir (gitignored).

## Box editor — live preview workflow

The box generator has an OpenSCAD-style watch-and-reload loop. In two terminals:

```bash
cd packaging/box
nix develop

# Terminal 1: regenerate SVGs when generate.js / presets.js / templates change
npm run watch

# Terminal 2: serve output/ with livereload
npm run preview
```

Then open <http://localhost:8765/>. Edit `presets.js` or `generate.js`, save,
and the browser tab reloads with the new SVGs.

## Vendor specs

Each `generate.js` has its vendor spec (size, bleed, DPI, color mode) hardcoded
as constants at the top. To swap vendors, edit those constants and the template
HTML/CSS — there's no plugin or abstraction layer, by design.

Current placeholders (confirm before ordering):

- **business card** — GotPrint landscape, 3.5×2" + 0.05" bleed
- **sticker** — StickerMule die-cut, 3×3" + 0.125" bleed
- **tape** — generic 2"-wide custom tape, 6" repeat unit
- **box** — Atomstack A40 Pro v2, layer-by-color SVG for LightBurn
- **carabiner** — 2×0.6" engrave area @ 600 DPI; tune `CARABINER` in
  `generate.js` (and the matching `html/body` size in `templates/logo.html`)
  to fit your hardware

## Adding a new asset

1. Copy whichever existing asset is closest (raster vs vector) into a new dir
2. Update `flake.nix` description, `package.json` name, and `generate.js`
   vendor specs
3. Replace the templates
4. Add the new dir to `ASSETS=(…)` in `build-all.sh`
