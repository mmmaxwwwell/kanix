/**
 * Stock module catalog.
 *
 * A *module* is a plate + one or more attachments assembled into a single
 * belt-mountable unit. The user-facing "Edit Modules" gallery lists these
 * stock recipes plus anything the user has saved; users can open a stock
 * module to copy + customise it. Auto-generated per-slot modules that live
 * on `beltModules` in loadouts.ts stay behind the scenes (referenced by
 * belt slots) but do not surface in the module gallery — those exist to
 * back the preset belts, not as end-user recipes.
 *
 * All stock modules currently target the 38mm belt with a 3x2 or 4x2 plate
 * (the only two plate variants supported by the module editor's plate
 * picker). Add new entries here as attachment support widens.
 */

import type { Module } from '../lib/editor/types';

/**
 * Every plate in the stock catalog. All 38mm, 3x2 or 4x2. Kept as a shared
 * constant so every entry below reuses the exact object shape the editor
 * expects (holes are populated at build time via plates.ts elsewhere; here
 * the shape is a mount-STL stub — the editor swaps in real geometry on
 * load via the plates prop).
 */
const PLATE_3X2_38 = {
  kind: 'plate' as const,
  slug: 'plate-3x2-38x5.3',
  name: 'Kanix Plate 3x2 (38mm, 5.3mm)',
  grid: '3x2' as const,
  thickness: 5.3 as const,
  beltWidth: 38 as const,
  scadFile: 'scad/plates/kanix_plate_3x2_38x5.3.scad',
  stlFile: 'plates/kanix_plate_3x2_38x5.3.stl',
  holes: [],
  beltMountHoles: [],
};

const PLATE_4X2_38 = {
  kind: 'plate' as const,
  slug: 'plate-4x2-38x5.3',
  name: 'Kanix Plate 4x2 (38mm, 5.3mm)',
  grid: '4x2' as const,
  thickness: 5.3 as const,
  beltWidth: 38 as const,
  scadFile: 'scad/plates/kanix_plate_4x2_38x5.3.scad',
  stlFile: 'plates/kanix_plate_4x2_38x5.3.stl',
  holes: [],
  beltMountHoles: [],
};

/**
 * Stock modules users can pick from the gallery. IDs are prefixed `stock-`
 * so they never collide with per-belt auto-generated IDs or user IDs.
 */
export const stockModules: Module[] = [
  {
    id: 'stock-blank-3x2',
    name: 'Blank Plate (3x2 · 38mm)',
    mount: PLATE_3X2_38,
    attachments: [],
  },
  {
    id: 'stock-blank-4x2',
    name: 'Blank Plate (4x2 · 38mm)',
    mount: PLATE_4X2_38,
    attachments: [],
  },
  {
    id: 'stock-clicker',
    name: 'Clicker Module',
    mount: PLATE_3X2_38,
    attachments: [
      {
        attachmentSlug: 'clicker-holder',
        variantId: '38mm',
        originCell: { row: 0, col: 0 },
        rotation: 0,
      },
    ],
  },
  {
    id: 'stock-treat-bag',
    name: 'Treat Bag Module',
    mount: PLATE_3X2_38,
    attachments: [
      {
        attachmentSlug: 'treat-bag-mount',
        originCell: { row: 0, col: 0 },
        rotation: 0,
      },
    ],
  },
  {
    id: 'stock-waste-bag',
    name: 'Waste Bag Module',
    mount: PLATE_3X2_38,
    attachments: [
      {
        attachmentSlug: 'waste-bag-dispenser',
        originCell: { row: 0, col: 0 },
        rotation: 0,
      },
    ],
  },
  {
    id: 'stock-flashlight-c3',
    name: 'Flashlight Module (Wuben C3)',
    mount: PLATE_3X2_38,
    attachments: [
      {
        attachmentSlug: 'flashlight-holster-c3',
        variantId: '38mm',
        originCell: { row: 0, col: 0 },
        rotation: 0,
      },
    ],
  },
  {
    id: 'stock-dump-bag',
    name: 'Dump Bag Module',
    mount: PLATE_3X2_38,
    attachments: [
      {
        attachmentSlug: 'dump-bag-mount',
        originCell: { row: 0, col: 0 },
        rotation: 0,
      },
    ],
  },
  {
    id: 'stock-carabiner-loops',
    name: 'Attachment Loop Pair',
    mount: PLATE_3X2_38,
    attachments: [
      {
        attachmentSlug: 'carabiner-clip',
        variantId: 'small',
        originCell: { row: 0, col: 0 },
        rotation: 0,
      },
      {
        attachmentSlug: 'carabiner-clip',
        variantId: 'small',
        originCell: { row: 0, col: 1 },
        rotation: 0,
      },
    ],
  },
  {
    id: 'stock-clicker-treat-4x2',
    name: 'Trainer Combo (4x2)',
    mount: PLATE_4X2_38,
    attachments: [
      {
        attachmentSlug: 'clicker-holder',
        variantId: '38mm',
        originCell: { row: 0, col: 0 },
        rotation: 0,
      },
      {
        attachmentSlug: 'treat-bag-mount',
        originCell: { row: 0, col: 2 },
        rotation: 0,
      },
    ],
  },
];
