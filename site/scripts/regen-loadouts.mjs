#!/usr/bin/env node
// regen-loadouts.mjs — Legacy Loadout -> Belt migrator per FR-900, FR-902.
//
// Reads loadouts.md (the authoring source) and the existing loadouts.ts,
// then emits a new loadouts.ts that adds `belts: Belt[]` and supporting
// `beltModules: Module[]` exports alongside the existing Loadout data.
//
// Usage: node site/scripts/regen-loadouts.mjs
//
// The script is one-shot: run it, review the diff, commit.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const LOADOUTS_MD = resolve(REPO_ROOT, 'loadouts.md');
const LOADOUTS_TS = resolve(REPO_ROOT, 'site', 'src', 'data', 'loadouts.ts');

// ---------------------------------------------------------------------------
// 1. Parse loadouts.md
// ---------------------------------------------------------------------------

function parseLoadoutsMd(md) {
  const loadouts = [];
  // Split on "## Loadout:" headings
  const sections = md.split(/^## Loadout:\s*/m).slice(1);

  for (const section of sections) {
    const loadout = {};

    const getField = (name) => {
      // Match from "### <name>\n\n" until the next "### " heading, "---" separator, or end of section.
      const re = new RegExp(`### ${name}\\s*\\n\\n([\\s\\S]*?)(?=\\n### |\\n---|$)`);
      const m = section.match(re);
      return m ? m[1].trim() : undefined;
    };

    loadout.slug = getField('Slug');
    loadout.name = getField('Name');
    loadout.tagline = getField('Tagline');
    loadout.description = getField('Description')?.replace(/\n/g, ' ');
    loadout.belt = getField('Belt'); // "1.5\"" or "2\""
    loadout.beltNote = getField('Belt note');

    const beltProduct = getField('Belt product');
    if (beltProduct) {
      const lines = beltProduct.split('\n').filter(l => l.trim());
      if (lines.length >= 2) {
        loadout.beltProduct = { name: lines[0].trim(), url: lines[1].trim() };
      }
    }

    // Parse modules
    const modulesRaw = getField('Modules');
    loadout.modules = modulesRaw ? parseModuleLines(modulesRaw) : [];

    loadouts.push(loadout);
  }

  return loadouts;
}

function parseModuleLines(raw) {
  const modules = [];
  const lines = raw.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line.startsWith('- ')) { i++; continue; }

    const content = line.slice(2).trim();

    // Check if this is a group entry
    const groupMatch = content.match(/^group\s+"([^"]+)"\s*(.*)/);
    if (groupMatch) {
      const entry = { groupLabel: groupMatch[1] };
      const rest = groupMatch[2];

      // Parse [plate] {angle=N} and note from rest
      const plateMatch = rest.match(/\[([^\]]+)\]/);
      if (plateMatch) entry.plate = plateMatch[1];

      const angleMatch = rest.match(/\{angle=([^}]+)\}/);
      if (angleMatch) entry.angle = parseFloat(angleMatch[1]);

      const noteMatch = rest.match(/\u2014\s*(.+)$/);
      if (noteMatch) entry.note = noteMatch[1].trim();

      // Read indented sub-lines for description and choices
      i++;
      while (i < lines.length) {
        const sub = lines[i];
        if (!sub.match(/^\s{2,}/)) break;
        const trimmed = sub.trim();
        if (trimmed.startsWith('description:')) {
          entry.groupDescription = trimmed.slice('description:'.length).trim();
        } else if (trimmed.startsWith('choices:')) {
          entry.choices = trimmed.slice('choices:'.length).trim().split(',').map(s => s.trim());
        }
        i++;
      }

      modules.push(entry);
      continue;
    }

    // Regular module entry
    const entry = {};

    // Extract slug (first word before any [ or { or em-dash)
    const slugMatch = content.match(/^([\w-]+)/);
    if (slugMatch) entry.slug = slugMatch[1];

    // Extract plate from [...]
    const plateMatch = content.match(/\[([^\]]+)\]/);
    if (plateMatch) entry.plate = plateMatch[1];

    // Extract variant from {variant=...}
    const variantMatch = content.match(/\{variant=([^}]+)\}/);
    if (variantMatch) {
      const val = variantMatch[1];
      if (val.includes(',')) {
        entry.variant = val.split(',').map(s => s.trim());
      } else {
        entry.variant = val.trim();
      }
    }

    // Extract angle from {angle=...}
    const angleMatch = content.match(/\{angle=([^}]+)\}/);
    if (angleMatch) entry.angle = parseFloat(angleMatch[1]);

    // Extract note after em-dash
    const noteMatch = content.match(/\u2014\s*(.+)$/);
    if (noteMatch) entry.note = noteMatch[1].trim();

    modules.push(entry);
    i++;
  }

  return modules;
}

// ---------------------------------------------------------------------------
// 2. Parse plate STL filename -> Mount reference
// ---------------------------------------------------------------------------

function parseMountFromPlate(plateStl) {
  if (!plateStl) return null;

  // Pattern: plates/kanix_plate_<grid>_<belt>x<thickness>.stl
  const plateMatch = plateStl.match(/kanix_plate_(\d+x\d+)_(\d+)x([\d.]+)\.stl$/);
  if (plateMatch) {
    const [, grid, beltStr, thicknessStr] = plateMatch;
    const beltWidth = parseInt(beltStr, 10);
    const thickness = parseFloat(thicknessStr);
    return {
      kind: 'plate',
      slug: `plate-${grid}-${beltWidth}x${thickness}`,
      grid,
      thickness,
      beltWidth,
      stlFile: plateStl,
    };
  }

  // Pattern: belt_clip_<grid>_<belt>mm.stl
  const clipMatch = plateStl.match(/belt_clip_(\d+x\d+)_(\d+)mm\.stl$/);
  if (clipMatch) {
    const [, grid, beltStr] = clipMatch;
    const beltWidth = parseInt(beltStr, 10);
    return {
      kind: 'belt-clip',
      slug: `belt-clip-${grid}-${beltWidth}`,
      grid,
      beltWidth,
      stlFile: plateStl,
    };
  }

  console.warn(`[regen-loadouts] Could not parse mount from plate STL: ${plateStl}`);
  return null;
}

// ---------------------------------------------------------------------------
// 3. Convert Loadout -> Belt + Module[]
// ---------------------------------------------------------------------------

function normalizeAngle(angle) {
  // Normalize to [0, 360)
  let a = angle % 360;
  if (a < 0) a += 360;
  return a;
}

function migrateBeltWidth(beltStr) {
  if (beltStr === '2"' || beltStr === '2"') return 52;
  return 38; // 1.5" default
}

function migrateLoadout(loadout) {
  const beltSlug = loadout.slug;
  const beltWidth = migrateBeltWidth(loadout.belt);
  const modules = [];
  const slots = [];
  let moduleIndex = 0;

  for (const entry of loadout.modules) {
    // --- Group entry: choices ---
    if (entry.choices && entry.choices.length > 0) {
      const candidateModuleIds = [];

      for (const choiceSlug of entry.choices) {
        const moduleId = `mod-${beltSlug}-${moduleIndex}`;
        moduleIndex++;

        const mount = parseMountFromPlate(entry.plate);

        const mod = {
          id: moduleId,
          name: choiceSlug, // Will be resolved to attachment name at output time
          _attachmentSlug: choiceSlug,
          mount,
          attachments: [{
            attachmentSlug: choiceSlug,
            originCell: { row: 0, col: 0 },
            rotation: 0,
          }],
        };

        modules.push(mod);
        candidateModuleIds.push(moduleId);
      }

      const slot = {
        kind: 'group',
        label: entry.groupLabel || 'Pick one',
        candidateModuleIds,
        angleDeg: entry.angle !== undefined ? normalizeAngle(entry.angle) : 0,
      };
      if (entry.groupDescription) {
        slot.groupDescription = entry.groupDescription;
      }
      slots.push(slot);
      continue;
    }

    // --- noModel entry with no plate ---
    if (!entry.plate && !entry.slug) {
      console.warn(`[regen-loadouts] Dropping entry in "${beltSlug}" — no slug and no plate.`);
      continue;
    }

    // --- Regular entry ---
    const mount = parseMountFromPlate(entry.plate);

    // Handle multi-variant entries: variant is string[]
    const variantIds = Array.isArray(entry.variant)
      ? entry.variant
      : entry.variant ? [entry.variant] : [undefined];

    const attachments = variantIds.map((vid, idx) => ({
      attachmentSlug: entry.slug,
      variantId: vid,
      originCell: { row: 0, col: idx },
      rotation: 0,
    }));

    const moduleId = `mod-${beltSlug}-${moduleIndex}`;
    moduleIndex++;

    // Build name: slug + variant info
    let name = entry.slug;
    if (entry.variant) {
      if (Array.isArray(entry.variant)) {
        name = `${entry.slug} (${entry.variant.join(', ')})`;
      } else {
        name = `${entry.slug} (${entry.variant})`;
      }
    }

    const mod = {
      id: moduleId,
      name,
      _attachmentSlug: entry.slug,
      mount, // null for noModel entries without a plate
      attachments,
    };

    // For noModel entries without a plate, warn but still include
    if (!mount) {
      console.warn(
        `[regen-loadouts] Module "${entry.slug}" in belt "${beltSlug}" has no plate — ` +
        `mount will be null. noModel entries are kept for round-trip fidelity.`
      );
    }

    modules.push(mod);

    if (entry.angle !== undefined) {
      slots.push({
        kind: 'single',
        moduleId,
        angleDeg: normalizeAngle(entry.angle),
      });
    } else {
      // Entries without an angle are omitted from the belt visualization
      // but still need a slot to be referenced
      slots.push({
        kind: 'single',
        moduleId,
        angleDeg: 0,
      });
    }
  }

  const belt = {
    slug: beltSlug,
    name: loadout.name,
    tagline: loadout.tagline,
    description: loadout.description,
    width: beltWidth,
    slots,
  };

  if (loadout.beltProduct) {
    belt.beltProducts = [{
      name: loadout.beltProduct.name,
      url: loadout.beltProduct.url,
    }];
    if (loadout.beltProduct.costCents !== undefined) {
      belt.beltProducts[0].costCents = loadout.beltProduct.costCents;
    }
  }

  return { belt, modules };
}

// ---------------------------------------------------------------------------
// 4. Generate the output TypeScript
// ---------------------------------------------------------------------------

function formatMount(mount) {
  if (!mount) return 'null as any'; // noModel entries
  if (mount.kind === 'plate') {
    return `{ kind: 'plate' as const, slug: ${JSON.stringify(mount.slug)}, name: '', grid: ${JSON.stringify(mount.grid)} as const, thickness: ${mount.thickness} as const, beltWidth: ${mount.beltWidth} as const, scadFile: '', stlFile: ${JSON.stringify(mount.stlFile)}, holes: [], beltMountHoles: [] }`;
  }
  if (mount.kind === 'belt-clip') {
    return `{ kind: 'belt-clip' as const, slug: ${JSON.stringify(mount.slug)}, name: '', grid: ${JSON.stringify(mount.grid)} as const, beltWidth: ${mount.beltWidth} as const, scadFile: '', stlFile: ${JSON.stringify(mount.stlFile)}, holes: [], beltMountHoles: [] }`;
  }
  return 'null as any';
}

function formatAttachmentPlacement(ap) {
  const parts = [
    `attachmentSlug: ${JSON.stringify(ap.attachmentSlug)}`,
  ];
  if (ap.variantId !== undefined) {
    parts.push(`variantId: ${JSON.stringify(ap.variantId)}`);
  }
  parts.push(`originCell: { row: ${ap.originCell.row}, col: ${ap.originCell.col} }`);
  parts.push(`rotation: ${ap.rotation} as const`);
  return `{ ${parts.join(', ')} }`;
}

function formatModule(mod) {
  const attachmentsStr = mod.attachments
    .map(ap => `      ${formatAttachmentPlacement(ap)}`)
    .join(',\n');

  return `  {
    id: ${JSON.stringify(mod.id)},
    name: ${JSON.stringify(mod.name)},
    mount: ${formatMount(mod.mount)},
    attachments: [
${attachmentsStr},
    ],
  }`;
}

function formatSlot(slot) {
  if (slot.kind === 'single') {
    return `  { kind: 'single' as const, moduleId: ${JSON.stringify(slot.moduleId)}, angleDeg: ${slot.angleDeg} }`;
  }
  if (slot.kind === 'group') {
    const parts = [
      `kind: 'group' as const`,
      `label: ${JSON.stringify(slot.label)}`,
    ];
    if (slot.groupDescription) {
      parts.push(`groupDescription: ${JSON.stringify(slot.groupDescription)}`);
    }
    parts.push(`candidateModuleIds: ${JSON.stringify(slot.candidateModuleIds)}`);
    parts.push(`angleDeg: ${slot.angleDeg}`);
    return `  { ${parts.join(', ')} }`;
  }
}

function formatBelt(belt) {
  const slotsStr = belt.slots.map(s => formatSlot(s)).join(',\n');

  const parts = [
    `  slug: ${JSON.stringify(belt.slug)}`,
    `  name: ${JSON.stringify(belt.name)}`,
  ];
  if (belt.tagline) parts.push(`  tagline: ${JSON.stringify(belt.tagline)}`);
  if (belt.description) parts.push(`  description: ${JSON.stringify(belt.description)}`);
  parts.push(`  width: ${belt.width} as const`);
  if (belt.beltProducts) {
    const bpStr = belt.beltProducts.map(bp => {
      const bpParts = [`name: ${JSON.stringify(bp.name)}`, `url: ${JSON.stringify(bp.url)}`];
      if (bp.costCents !== undefined) bpParts.push(`costCents: ${bp.costCents}`);
      return `{ ${bpParts.join(', ')} }`;
    }).join(', ');
    parts.push(`  beltProducts: [${bpStr}]`);
  }
  parts.push(`  slots: [\n${slotsStr},\n  ]`);

  return `{\n${parts.join(',\n')},\n}`;
}

function generateOutput(allBelts, allModules, existingTs) {
  // The new loadouts.ts keeps the existing content and appends
  // Belt[] + Module[] exports at the end.

  // Check if belts/beltModules exports already exist in the file
  const hasBeltsExport = /^export const belts:/m.test(existingTs);

  let output = existingTs;

  // Remove any previous generated belt/module block
  if (hasBeltsExport) {
    output = output.replace(
      /\n\/\/ --- BEGIN GENERATED BELT DATA.*?\/\/ --- END GENERATED BELT DATA ---\n?/s,
      '\n'
    );
  }

  // Build the generated block
  const modulesStr = allModules.map(m => formatModule(m)).join(',\n');
  const beltsStr = allBelts.map(b => formatBelt(b)).join(',\n');

  const block = `
// --- BEGIN GENERATED BELT DATA (FR-900, FR-902) ---
// Generated by site/scripts/regen-loadouts.mjs from loadouts.md.
// Do not edit this section by hand — re-run the migrator instead.

import type { Belt, Module as EditorModule, Slot, SingleSlot, GroupSlot, Mount, Plate, BeltClip, AttachmentPlacement } from '../lib/editor/types';

/**
 * Synthesized Module records for all belt entries.
 * Module IDs follow the pattern \`mod-<beltSlug>-<index>\`.
 */
export const beltModules: EditorModule[] = [
${modulesStr},
];

/**
 * Migrated Belt records — one per legacy Loadout entry.
 * Each Belt references Modules from \`beltModules\` via Slot.moduleId.
 */
export const belts: Belt[] = [
${beltsStr},
];
// --- END GENERATED BELT DATA ---
`;

  output = output.trimEnd() + '\n' + block;

  return output;
}

// ---------------------------------------------------------------------------
// 5. Main
// ---------------------------------------------------------------------------

function main() {
  console.log('[regen-loadouts] Reading loadouts.md...');
  const md = readFileSync(LOADOUTS_MD, 'utf-8');
  const parsedLoadouts = parseLoadoutsMd(md);
  console.log(`[regen-loadouts] Parsed ${parsedLoadouts.length} loadout(s) from loadouts.md.`);

  console.log('[regen-loadouts] Reading existing loadouts.ts...');
  const existingTs = readFileSync(LOADOUTS_TS, 'utf-8');

  const allBelts = [];
  const allModules = [];

  for (const loadout of parsedLoadouts) {
    const { belt, modules } = migrateLoadout(loadout);
    allBelts.push(belt);
    allModules.push(...modules);
  }

  console.log(`[regen-loadouts] Migrated ${allBelts.length} belt(s), ${allModules.length} module(s).`);

  const output = generateOutput(allBelts, allModules, existingTs);
  writeFileSync(LOADOUTS_TS, output, 'utf-8');
  console.log(`[regen-loadouts] Wrote ${LOADOUTS_TS}`);
  console.log('[regen-loadouts] Done. Run `cd site && npx tsc --noEmit && npm run build` to verify.');
}

main();
