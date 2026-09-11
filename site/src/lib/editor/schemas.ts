/**
 * Valibot runtime schemas for belt-editor types.
 *
 * These schemas enforce the invariants from data-model.md's
 * "Validation rules" table at runtime (save, import, load).
 *
 * Security limits (Enterprise Infrastructure spec):
 *   - Max string length per field: 1KB (1024 chars)
 *   - Max bundle size after decompression: 256KB (262144 bytes)
 */
import * as v from 'valibot';

/** Max characters for any single string field (1KB). */
const MAX_STRING_LENGTH = 1024;

/** Max byte size of a serialized ExportBundle (256KB). */
const MAX_BUNDLE_BYTES = 262144;

/** Bounded string: rejects values longer than 1KB. */
const str1KB = () => v.pipe(v.string(), v.maxLength(MAX_STRING_LENGTH));

// -- HoleSpec --

export const HoleSpecSchema = v.object({
  name: str1KB(),
  x: v.number(),
  y: v.number(),
  z: v.number(),
  normal: v.pipe(
    v.tuple([v.number(), v.number(), v.number()]),
  ),
  boltSize: str1KB(),
});

// -- Product (from attachments.ts) --

export const ProductSchema = v.object({
  name: str1KB(),
  url: str1KB(),
  required: v.optional(v.boolean()),
  recommended: v.optional(v.boolean()),
  costCents: v.optional(v.number()),
});

// -- AttachmentVariant --

export const AttachmentVariantSchema = v.object({
  id: str1KB(),
  label: str1KB(),
  stlFile: str1KB(),
  holes: v.array(HoleSpecSchema),
  products: v.optional(v.array(ProductSchema)),
});

// -- AttachmentCategory --

export const AttachmentCategorySchema = v.union([
  v.literal('leash'),
  v.literal('carabiner'),
  v.literal('holster'),
  v.literal('pouch'),
  v.literal('light'),
  v.literal('clicker'),
  v.literal('bag-mount'),
  v.literal('other'),
]);

// -- Attachment --
// Invariant: holes.length >= 1 (unless noModel)

export const AttachmentSchema = v.pipe(
  v.object({
    slug: str1KB(),
    name: str1KB(),
    description: str1KB(),
    category: AttachmentCategorySchema,
    scadFile: str1KB(),
    stlFile: str1KB(),
    holes: v.array(HoleSpecSchema),
    variants: v.optional(v.array(AttachmentVariantSchema)),
    products: v.array(ProductSchema),
    noModel: v.optional(v.literal(true)),
  }),
  v.check(
    (a) => a.noModel === true || a.holes.length >= 1,
    'Attachment must have at least 1 hole (unless noModel)',
  ),
);

// -- Grid --

export const GridSchema = v.union([
  v.literal('3x2'),
  v.literal('4x2'),
  v.literal('3x3'),
  v.literal('4x3'),
]);

// -- Plate --
// Invariants: holes.length >= grid_cols × grid_rows; beltMountHoles.length >= 2

const gridMinHoles: Record<string, number> = {
  '3x2': 6,
  '4x2': 8,
  '3x3': 9,
  '4x3': 12,
};

export const PlateSchema = v.pipe(
  v.object({
    kind: v.literal('plate'),
    slug: str1KB(),
    name: str1KB(),
    grid: GridSchema,
    thickness: v.union([v.literal(5.3), v.literal(6.5), v.literal(12)]),
    beltWidth: v.union([v.literal(38), v.literal(52)]),
    scadFile: str1KB(),
    stlFile: str1KB(),
    holes: v.array(HoleSpecSchema),
    beltMountHoles: v.array(HoleSpecSchema),
  }),
  v.check(
    (p) => p.holes.length >= gridMinHoles[p.grid],
    'Plate must have at least grid_cols × grid_rows holes',
  ),
  v.check(
    (p) => p.beltMountHoles.length >= 2,
    'Plate must have at least 2 beltMountHoles',
  ),
);

// -- BeltClip --
// Invariants: beltMountHoles.length >= 2

export const BeltClipSchema = v.pipe(
  v.object({
    kind: v.literal('belt-clip'),
    slug: str1KB(),
    name: str1KB(),
    grid: GridSchema,
    beltWidth: v.union([v.literal(38), v.literal(52)]),
    scadFile: str1KB(),
    stlFile: str1KB(),
    holes: v.array(HoleSpecSchema),
    beltMountHoles: v.array(HoleSpecSchema),
  }),
  v.check(
    (bc) => bc.beltMountHoles.length >= 2,
    'BeltClip must have at least 2 beltMountHoles',
  ),
);

// -- Mount (discriminated union) --

export const MountSchema = v.variant('kind', [PlateSchema, BeltClipSchema]);

// -- AttachmentPlacement --

export const AttachmentPlacementSchema = v.object({
  attachmentSlug: str1KB(),
  variantId: v.optional(str1KB()),
  originCell: v.object({
    row: v.number(),
    col: v.number(),
  }),
  rotation: v.union([
    v.literal(0),
    v.literal(90),
    v.literal(180),
    v.literal(270),
  ]),
});

// -- Module --
// Invariant: attachments.length >= 1

export const ModuleSchema = v.pipe(
  v.object({
    id: str1KB(),
    name: str1KB(),
    mount: MountSchema,
    attachments: v.array(AttachmentPlacementSchema),
    validatedCollisions: v.optional(v.literal(false)),
    updatedAt: v.optional(str1KB()),
  }),
  v.check(
    (m) => m.attachments.length >= 1,
    'Module must have at least 1 attachment placement',
  ),
);

// -- SingleSlot --
// Invariant: 0 <= angleDeg < 360

export const SingleSlotSchema = v.pipe(
  v.object({
    kind: v.literal('single'),
    moduleId: str1KB(),
    angleDeg: v.number(),
  }),
  v.check(
    (s) => s.angleDeg >= 0 && s.angleDeg < 360,
    'SingleSlot.angleDeg must be in [0, 360)',
  ),
);

// -- GroupSlot --
// Invariants: candidateModuleIds.length >= 2; 0 <= angleDeg < 360

export const GroupSlotSchema = v.pipe(
  v.object({
    kind: v.literal('group'),
    label: str1KB(),
    groupDescription: v.optional(str1KB()),
    candidateModuleIds: v.array(str1KB()),
    angleDeg: v.number(),
  }),
  v.check(
    (g) => g.candidateModuleIds.length >= 2,
    'GroupSlot must have at least 2 candidateModuleIds',
  ),
  v.check(
    (g) => g.angleDeg >= 0 && g.angleDeg < 360,
    'GroupSlot.angleDeg must be in [0, 360)',
  ),
);

// -- Slot (discriminated union) --

export const SlotSchema = v.variant('kind', [
  SingleSlotSchema,
  GroupSlotSchema,
]);

// -- Belt --
// Invariant: width > 0 (parametric belt height in mm; formerly restricted to 38 | 52).

export const BeltSchema = v.object({
  slug: str1KB(),
  name: str1KB(),
  tagline: v.optional(str1KB()),
  description: v.optional(str1KB()),
  width: v.pipe(v.number(), v.minValue(1)),
  beltProducts: v.optional(v.array(ProductSchema)),
  slots: v.array(SlotSchema),
  updatedAt: v.optional(str1KB()),
});

// -- ExportBundle --
// Invariant: schemaVersion is a known version (currently only 1)
// Security: serialized size must be <= 256KB

export const ExportBundleSchema = v.pipe(
  v.object({
    schemaVersion: v.number(),
    modules: v.array(ModuleSchema),
    belts: v.array(BeltSchema),
  }),
  v.check(
    (b) => b.schemaVersion === 1,
    'ExportBundle.schemaVersion must be a known version (currently 1)',
  ),
  v.check(
    (b) => new TextEncoder().encode(JSON.stringify(b)).byteLength <= MAX_BUNDLE_BYTES,
    `ExportBundle exceeds maximum size of ${MAX_BUNDLE_BYTES} bytes (256KB) after decompression`,
  ),
);
