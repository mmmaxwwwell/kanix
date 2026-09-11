// Box-net generator for Atomstack A40 Pro v2 via LightBurn-compatible SVG.
// Layer convention: red stroke = cut, blue = score (fold lines), black = engrave.
//
// Layout: classic 6-panel crash-lock-style net.
//   ┌──────┬───────────┬──────┬───────────┐
//   │      │   top     │      │  bottom   │
//   │ side ├───────────┤ side ├───────────┤
//   │      │  front    │      │  back     │
//   └──────┴───────────┴──────┴───────────┘
// Score lines run along every panel boundary; outer edge is a single cut path.
// Engraving region is centered on the top panel.

const fs = require("fs");
const path = require("path");
const { presets, materialThicknessMm, layers } = require("./presets");

const OUTPUT_DIR = path.join(__dirname, "output");
const MM_PER_PX = 1 / 3.7795275591; // 1 user-unit = 1px = ~0.2645mm; we keep SVG in mm directly via width="Xmm"

function buildNet({ name, innerLMm, innerWMm, innerHMm }) {
  const t = materialThicknessMm;
  const L = innerLMm;
  const W = innerWMm;
  const H = innerHMm;

  // Outer net bounding box (very simplified for v0 — no flaps/tabs yet).
  // Width across:  H + L + H + L
  // Height across: H + W + H
  const netW = 2 * H + 2 * L;
  const netH = 2 * H + W;

  const margin = 10; // mm of whitespace around net
  const docW = netW + margin * 2;
  const docH = netH + margin * 2;

  const x0 = margin;
  const y0 = margin;

  const cutColor = layers.cut;
  const scoreColor = layers.score;
  const engraveColor = layers.engrave;

  // Outer cut: rectangle around full net.
  const outerCut = `<rect x="${x0}" y="${y0}" width="${netW}" height="${netH}" fill="none" stroke="${cutColor}" stroke-width="0.1" />`;

  // Score lines (folds) — vertical column boundaries
  const colXs = [H, H + L, 2 * H + L].map((d) => x0 + d);
  const rowYs = [H, H + W].map((d) => y0 + d);

  const vScores = colXs
    .map(
      (x) =>
        `<line x1="${x}" y1="${y0}" x2="${x}" y2="${y0 + netH}" stroke="${scoreColor}" stroke-width="0.1" />`,
    )
    .join("\n  ");
  const hScores = rowYs
    .map(
      (y) =>
        `<line x1="${x0}" y1="${y}" x2="${x0 + netW}" y2="${y}" stroke="${scoreColor}" stroke-width="0.1" />`,
    )
    .join("\n  ");

  // Engraving on top panel (the L x W panel between the two side strips,
  // top row). Top panel: x in [x0+H, x0+H+L], y in [y0, y0+H]... wait that's a side.
  // Re-using the layout sketch: top panel is row 0 of the central column,
  // which has height H. Actually the natural net puts the top/bottom in the
  // tall central columns. For v0 simplicity, engrave label on the central
  // top region: x in [x0+H, x0+H+L], y in [y0+H, y0+H+W] (this is the front
  // panel, big and flat — best place for a shipping label engraving).
  const labelX = x0 + H + L / 2;
  const labelY = y0 + H + W / 2;
  const engraving = `
  <g stroke="${engraveColor}" fill="${engraveColor}" font-family="monospace" text-anchor="middle">
    <text x="${labelX}" y="${labelY - 6}" font-size="6">KANIX</text>
    <text x="${labelX}" y="${labelY + 4}" font-size="3">${name} box · ${L}×${W}×${H}mm inner</text>
    <text x="${labelX}" y="${labelY + 10}" font-size="2.5">material ${t}mm · A40 Pro v2</text>
  </g>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="${docW}mm" height="${docH}mm"
     viewBox="0 0 ${docW} ${docH}">
  <title>Kanix box net — ${name}</title>
  <desc>Inner ${L}×${W}×${H}mm. Material ${t}mm. Red=cut, blue=score, black=engrave.</desc>
  ${outerCut}
  ${vScores}
  ${hScores}
  ${engraving}
</svg>
`;
}

function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  for (const preset of presets) {
    const svg = buildNet(preset);
    const out = path.join(OUTPUT_DIR, `box-${preset.name}.svg`);
    fs.writeFileSync(out, svg);
    console.log(`Wrote ${out}`);
  }

  // Also drop an index.html that lists all SVGs for the livereload preview.
  const indexHtml = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Kanix box previews</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 20px; background: #fafafa; }
  h2 { margin: 24px 0 8px; }
  .row { display: flex; flex-wrap: wrap; gap: 20px; }
  .card { background: #fff; padding: 12px; border: 1px solid #ddd; }
  .card object { display: block; max-width: 600px; max-height: 400px; border: 1px dashed #ccc; }
</style></head>
<body>
  <h1>Kanix box nets — preview</h1>
  <p>Live-reloads on save. Run <code>npm run watch</code> in one terminal, <code>npm run preview</code> in another, then open <a href="http://localhost:8765/">localhost:8765</a>.</p>
  <div class="row">
    ${presets
      .map(
        (p) => `
    <div class="card">
      <h2>${p.name} — ${p.innerLMm}×${p.innerWMm}×${p.innerHMm}mm inner</h2>
      <object data="box-${p.name}.svg" type="image/svg+xml"></object>
    </div>`,
      )
      .join("")}
  </div>
</body></html>`;
  fs.writeFileSync(path.join(OUTPUT_DIR, "index.html"), indexHtml);
  console.log(`Wrote ${path.join(OUTPUT_DIR, "index.html")}`);
}

main();
