/**
 * SC-003: Vitest + OpenSCAD subprocess round-trip test.
 *
 * For every Attachment in attachments.ts (that has a SCAD model), for every
 * cardinal rotation, verifies that snap.ts's computed bolt-hole world
 * coordinates match the OpenSCAD-rendered anchor positions to within ±0.5mm.
 *
 * Round-trip flow:
 *   1. Load attachment bolt-hole positions from .holes.json (extracted by OpenSCAD)
 *   2. Load a compatible plate's bolt-hole positions from .holes.json
 *   3. Run an OpenSCAD subprocess that computes world positions after rotation
 *      + translation (OpenSCAD ground truth)
 *   4. Call snap() with the same data
 *   5. Compare snap()'s worldX/worldY against OpenSCAD's within ±0.5mm
 */
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { snap } from '../../src/lib/editor/snap';
import type { Attachment as EditorAttachment, Plate, HoleSpec } from '../../src/lib/editor/types';
import { attachments } from '../../src/data/attachments';
import type { Attachment as DataAttachment } from '../../src/data/attachments';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..', '..', '..');
const SCAD_DIR = join(REPO_ROOT, 'scad');
const TOLERANCE_MM = 0.5;
const ROTATIONS = [0, 90, 180, 270] as const;

// --- .holes.json schema ---
interface AnchorJson {
  name: string;
  x: number;
  y: number;
  z: number;
  normal: [number, number, number];
  boltSize: string;
}
interface HolesJson {
  model: string;
  anchors: AnchorJson[];
}

// --- Helpers ---

function loadHolesJson(scadFile: string): HolesJson {
  const holesPath = join(REPO_ROOT, scadFile.replace('.scad', '.holes.json'));
  return JSON.parse(readFileSync(holesPath, 'utf-8'));
}

function anchorsToHoleSpecs(anchors: AnchorJson[]): HoleSpec[] {
  return anchors.map((a) => ({
    name: a.name,
    x: a.x,
    y: a.y,
    z: a.z,
    normal: a.normal,
    boltSize: a.boltSize,
  }));
}

/** Infer grid dimensions from hole names (bolt_<col>_<row>, 1-indexed). */
function inferGrid(holes: HoleSpec[]): { cols: number; rows: number } {
  let maxCol = 0;
  let maxRow = 0;
  for (const h of holes) {
    const m = h.name.match(/^bolt_(\d+)_(\d+)$/);
    if (m) {
      maxCol = Math.max(maxCol, parseInt(m[1], 10));
      maxRow = Math.max(maxRow, parseInt(m[2], 10));
    }
  }
  return { cols: maxCol, rows: maxRow };
}

/**
 * Find a plate .holes.json that can accommodate the given attachment grid.
 * Partial-grid attachments (e.g., 1-row carabiner clips) mount on full plates,
 * so we pick the smallest available plate with at least `cols` columns and
 * at least `rows` rows.
 */
function findPlateHolesJson(cols: number, rows: number): HolesJson {
  // Available plate sizes (sorted smallest first)
  const availablePlates: Array<{ cols: number; rows: number; belt: string }> = [
    { cols: 2, rows: 2, belt: '38x5.3' },
    { cols: 3, rows: 2, belt: '38x5.3' },
    { cols: 4, rows: 2, belt: '38x5.3' },
    { cols: 2, rows: 3, belt: '52x6.5' },
    { cols: 3, rows: 3, belt: '52x6.5' },
    { cols: 4, rows: 3, belt: '52x6.5' },
  ];
  const plate = availablePlates.find(
    (p) => p.cols >= cols && p.rows >= rows,
  );
  if (!plate) {
    throw new Error(
      `No plate found for attachment grid ${cols}x${rows}`,
    );
  }
  const platePath = `scad/plates/kanix_plate_${plate.cols}x${plate.rows}_${plate.belt}.scad`;
  return loadHolesJson(platePath);
}

/** Build an EditorAttachment from .holes.json anchors. */
function buildEditorAttachment(
  slug: string,
  holes: HoleSpec[],
): EditorAttachment {
  return {
    slug,
    name: slug,
    description: '',
    category: 'other',
    scadFile: '',
    stlFile: '',
    holes,
    products: [],
  };
}

/** Build a Plate from .holes.json anchors. */
function buildPlate(
  cols: number,
  rows: number,
  holes: HoleSpec[],
): Plate {
  const beltHoles = holes.filter((h) => h.name.startsWith('belt_'));
  const boltHoles = holes.filter((h) => h.name.startsWith('bolt_'));
  return {
    kind: 'plate',
    slug: `plate-${cols}x${rows}`,
    name: `Plate ${cols}x${rows}`,
    grid: `${cols}x${rows}` as Plate['grid'],
    thickness: rows <= 2 ? 5.3 : 6.5,
    beltWidth: rows <= 2 ? 38 : 52,
    scadFile: '',
    stlFile: '',
    holes: boltHoles,
    beltMountHoles: beltHoles,
  };
}

/**
 * Run an OpenSCAD subprocess to compute world positions of attachment holes
 * after rotation + translation. Returns a map of hole name → {x, y}.
 *
 * The SCAD script uses OpenSCAD's math (cos/sin in degrees) as ground truth.
 */
function computeWorldPositionsViaOpenSCAD(
  attHoles: HoleSpec[],
  originHole: HoleSpec,
  rotation: number,
): Map<string, { x: number; y: number }> {
  const anchor = attHoles[0];
  const lines: string[] = [
    '// Auto-generated round-trip verification script',
  ];

  for (let i = 0; i < attHoles.length; i++) {
    const h = attHoles[i];
    lines.push(`// Hole ${i}: ${h.name}`);
    lines.push(`_ldx_${i} = ${h.x} - (${anchor.x});`);
    lines.push(`_ldy_${i} = ${h.y} - (${anchor.y});`);
    lines.push(
      `_rx_${i} = _ldx_${i} * cos(${rotation}) - _ldy_${i} * sin(${rotation});`,
    );
    lines.push(
      `_ry_${i} = _ldx_${i} * sin(${rotation}) + _ldy_${i} * cos(${rotation});`,
    );
    lines.push(`_wx_${i} = ${originHole.x} + _rx_${i};`);
    lines.push(`_wy_${i} = ${originHole.y} + _ry_${i};`);
    lines.push(
      `echo(str("WORLD|${h.name}|", _wx_${i}, "|", _wy_${i}));`,
    );
  }

  const tmpDir = mkdtempSync(join(tmpdir(), 'scad-rt-'));
  const scriptPath = join(tmpDir, 'roundtrip.scad');
  writeFileSync(scriptPath, lines.join('\n'));

  let output: string;
  try {
    // OpenSCAD echoes to stderr; use spawnSync to capture both streams
    const result = spawnSync(
      'openscad',
      ['--export-format=csg', '-o', join(tmpDir, 'out.csg'), scriptPath],
      { encoding: 'utf-8', timeout: 30_000 },
    );
    output = (result.stderr ?? '') + (result.stdout ?? '');
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }

  const worldPositions = new Map<string, { x: number; y: number }>();
  for (const line of output.split('\n')) {
    const m = line.match(
      /ECHO:\s*"WORLD\|([^|]+)\|([-\d.e+]+)\|([-\d.e+]+)"/,
    );
    if (m) {
      worldPositions.set(m[1], {
        x: parseFloat(m[2]),
        y: parseFloat(m[3]),
      });
    }
  }

  return worldPositions;
}

/**
 * Collect all scadFiles from an attachment (primary + variant options).
 * Returns an array of { label, scadFile } entries.
 */
function collectScadEntries(
  att: DataAttachment,
): Array<{ label: string; scadFile: string }> {
  const entries: Array<{ label: string; scadFile: string }> = [];

  if (att.scadFile) {
    entries.push({ label: att.slug, scadFile: att.scadFile });
  }

  if (att.genericVariants) {
    for (const group of att.genericVariants.groups) {
      for (const opt of group.options) {
        // Skip if same as primary
        if (opt.scadFile !== att.scadFile) {
          entries.push({
            label: `${att.slug}/${opt.id}`,
            scadFile: opt.scadFile,
          });
        }
      }
    }
  }

  return entries;
}

// --- Tests ---

describe('SC-003: SCAD round-trip bolt-hole alignment', () => {
  // Filter to testable attachments (have a scadFile, are not noModel, are not plates)
  const testableAttachments = attachments.filter(
    (att) => att.scadFile && !att.noModel && att.slug !== 'kanix-plate',
  );

  it('has at least one testable attachment', () => {
    expect(testableAttachments.length).toBeGreaterThan(0);
  });

  for (const att of testableAttachments) {
    const scadEntries = collectScadEntries(att);

    for (const entry of scadEntries) {
      describe(`${entry.label}`, () => {
        it(`has a .holes.json file`, () => {
          const holesPath = join(
            REPO_ROOT,
            entry.scadFile.replace('.scad', '.holes.json'),
          );
          expect(
            () => readFileSync(holesPath, 'utf-8'),
            `Missing .holes.json for ${entry.label} (${entry.scadFile}). ` +
              `Run the hole extractor or add BOSL2 anchors per PREREQ-3.`,
          ).not.toThrow();
        });

        it(`has at least one anchor`, () => {
          const holesJson = loadHolesJson(entry.scadFile);
          expect(
            holesJson.anchors.length,
            `Empty anchors for ${entry.label}`,
          ).toBeGreaterThan(0);
        });

        for (const rotation of ROTATIONS) {
          it(`rotation ${rotation}°: snap.ts matches OpenSCAD`, () => {
            const holesJson = loadHolesJson(entry.scadFile);
            const attHoles = anchorsToHoleSpecs(holesJson.anchors);
            const grid = inferGrid(attHoles);

            // Find a compatible plate
            const plateJson = findPlateHolesJson(grid.cols, grid.rows);
            const plateHoles = anchorsToHoleSpecs(plateJson.anchors);
            const plate = buildPlate(grid.cols, grid.rows, plateHoles);

            // Pick an origin cell: center of the grid (safe for all rotations)
            const centerCol = Math.floor((grid.cols - 1) / 2);
            const centerRow = Math.floor((grid.rows - 1) / 2);

            // Find the plate hole at the origin cell
            const originName = `bolt_${centerCol + 1}_${centerRow + 1}`;
            const originHole = plateHoles.find(
              (h) => h.name === originName,
            );
            expect(
              originHole,
              `No plate hole at ${originName}`,
            ).toBeDefined();

            // OpenSCAD ground truth
            const openscadWorld = computeWorldPositionsViaOpenSCAD(
              attHoles,
              originHole!,
              rotation,
            );
            expect(
              openscadWorld.size,
              `OpenSCAD returned no world positions for ${entry.label} at ${rotation}°`,
            ).toBeGreaterThan(0);

            // snap.ts computation
            const editorAtt = buildEditorAttachment(entry.label, attHoles);
            const result = snap(
              editorAtt,
              null,
              plate,
              { row: centerRow, col: centerCol },
              rotation,
            );

            // Compare each hole's world position
            for (const holeResult of result.holes) {
              const scadPos = openscadWorld.get(holeResult.hole.name);
              expect(
                scadPos,
                `OpenSCAD did not emit position for ${holeResult.hole.name}`,
              ).toBeDefined();

              expect(
                Math.abs(holeResult.worldX - scadPos!.x),
                `X mismatch for ${holeResult.hole.name} at ${rotation}°: ` +
                  `snap=${holeResult.worldX}, scad=${scadPos!.x}`,
              ).toBeLessThanOrEqual(TOLERANCE_MM);

              expect(
                Math.abs(holeResult.worldY - scadPos!.y),
                `Y mismatch for ${holeResult.hole.name} at ${rotation}°: ` +
                  `snap=${holeResult.worldY}, scad=${scadPos!.y}`,
              ).toBeLessThanOrEqual(TOLERANCE_MM);
            }
          });
        }
      });
    }
  }

  // Belt clip variants (these are mounts, not attachments, but they have bolt holes too)
  const beltClip = attachments.find((a) => a.slug === 'belt-clip');
  if (beltClip?.genericVariants) {
    for (const group of beltClip.genericVariants.groups) {
      for (const opt of group.options) {
        describe(`belt-clip/${opt.id}`, () => {
          it(`has a .holes.json file`, () => {
            const holesPath = join(
              REPO_ROOT,
              opt.scadFile.replace('.scad', '.holes.json'),
            );
            expect(
              () => readFileSync(holesPath, 'utf-8'),
              `Missing .holes.json for belt-clip/${opt.id}`,
            ).not.toThrow();
          });

          it(`has at least one anchor`, () => {
            const holesJson = loadHolesJson(opt.scadFile);
            expect(holesJson.anchors.length).toBeGreaterThan(0);
          });
        });
      }
    }
  }

  // Kanix plate variants — verify plates have anchors
  const kanixPlate = attachments.find((a) => a.slug === 'kanix-plate');
  if (kanixPlate?.variants) {
    for (const variant of kanixPlate.variants.variants) {
      describe(`kanix-plate/${variant.grid}`, () => {
        it(`has a .holes.json file with anchors`, () => {
          const holesJson = loadHolesJson(variant.scadFile);
          expect(
            holesJson.anchors.length,
            `No anchors for plate ${variant.grid}`,
          ).toBeGreaterThan(0);
        });
      });
    }
  }
});
