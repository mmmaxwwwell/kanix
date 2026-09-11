import type { Product } from '../../data/attachments';

/**
 * A single bolt hole on a Mount or Attachment, extracted from a BOSL2
 * named anchor in the model's SCAD source.
 */
export interface HoleSpec {
  /**
   * Anchor name from the SCAD source. Convention:
   *   Mount bolt holes: `bolt_<col>_<row>` (1-indexed)
   *   Mount belt-mount holes: `belt_<n>` (1-indexed)
   *   Attachment bolt holes: `bolt_<n>` (1-indexed, in declaration order)
   * Acts as a stable identity across edits.
   */
  name: string;

  /** Position in millimeters, model-local frame. */
  x: number;
  y: number;
  z: number;

  /**
   * Outward normal (unit vector). For Kanix flat-plate holes this is
   * always [0, 0, 1] (Z+, away from belt). Kept for future
   * non-flat mounts.
   */
  normal: [number, number, number];

  /**
   * Bolt diameter spec, e.g. "M3", "M5". "unknown" if the SCAD
   * author didn't annotate; build warns and the hardware list
   * falls back to "× ?mm" per FR-702.
   */
  boltSize: string;
}

/**
 * Sub-type of an Attachment, e.g. `carabiner-clip / tiny` vs
 * `carabiner-clip / small`. Each variant has its own STL and bolt-hole
 * pattern (extracted from its SCAD).
 */
export interface AttachmentVariant {
  /** Unique within the parent Attachment. */
  id: string;
  /** Display label e.g. "Tiny", "Small", "Strong". */
  label: string;
  /** STL filename relative to site/public/models/. */
  stlFile: string;
  /** Holes for THIS variant (each variant has its own SCAD + extract). */
  holes: HoleSpec[];
  /** Product links specific to this variant. */
  products?: Product[];
}

/**
 * A single 3D-printed accessory. Replaces the existing `Module` type in
 * `modules.ts`. Authored in `site/src/data/attachments.ts`.
 */
export interface Attachment {
  /** Stable slug; used in URLs and as the lookup key. */
  slug: string;
  /** Display name. */
  name: string;
  /** Marketing one-liner. */
  description: string;
  /**
   * Category for palette grouping (FR-301).
   */
  category: AttachmentCategory;
  /** Primary SCAD file (relative to repo root). */
  scadFile: string;
  /** Primary STL file (relative to site/public/models/). */
  stlFile: string;
  /**
   * Bolt holes extracted from the primary SCAD. Inlined at build
   * time from <model>.holes.json.
   */
  holes: HoleSpec[];
  /**
   * Variants of this attachment (e.g. sizes). If empty, the
   * attachment is a single-variant item.
   */
  variants?: AttachmentVariant[];
  /** Third-party Amazon products this attachment is designed for. */
  products: Product[];
  /** Marker for attachments that have no 3D body (e.g. heel lead). */
  noModel?: true;
}

export type AttachmentCategory =
  | 'leash'
  | 'carabiner'
  | 'holster'
  | 'pouch'
  | 'light'
  | 'clicker'
  | 'bag-mount'
  | 'other';

/** Rectangular mounting plate. */
export interface Plate {
  kind: 'plate';
  /** Stable slug, e.g. 'plate-3x3-52x12'. */
  slug: string;
  /** Display name. */
  name: string;
  /** Grid: <cols>x<rows>. v1 set: 3x2, 4x2, 3x3, 4x3. */
  grid: '3x2' | '4x2' | '3x3' | '4x3';
  /** Belt thickness in mm. 38mm belt -> 5.3; 52mm -> 6.5 or 12. */
  thickness: 5.3 | 6.5 | 12;
  /** Belt width compatibility (derived from grid rows). */
  beltWidth: 38 | 52;
  /** SCAD file path (relative to repo root). */
  scadFile: string;
  /** STL file path (relative to site/public/models/). */
  stlFile: string;
  /**
   * Plate-side bolt holes (where attachments mount). Inlined from
   * the extracted .holes.json at build time.
   */
  holes: HoleSpec[];
  /** Bolt holes that secure the plate to the belt. */
  beltMountHoles: HoleSpec[];
}

/**
 * Simpler mount for lower-profile attachments. Same grid set as Plate but
 * its own SCAD fixtures.
 */
export interface BeltClip {
  kind: 'belt-clip';
  slug: string;
  name: string;
  grid: '3x2' | '4x2' | '3x3' | '4x3';
  /** Derived from grid rows. */
  beltWidth: 38 | 52;
  scadFile: string;
  stlFile: string;
  holes: HoleSpec[];
  beltMountHoles: HoleSpec[];
}

/** Discriminated union of mount subtypes. */
export type Mount = Plate | BeltClip;

/** One Attachment placed on one Mount cell with a cardinal rotation. */
export interface AttachmentPlacement {
  /** References Attachment.slug in attachments.ts. */
  attachmentSlug: string;
  /** When the Attachment has variants, which one. Required if variants exist. */
  variantId?: string;
  /**
   * The Mount-grid cell where this attachment's ANCHOR HOLE sits.
   * The anchor hole is holes[0] of the attachment (or variant) per
   * FR-107. Cells are 0-indexed; row 0 is +Y edge (up belt),
   * col 0 is -X edge.
   */
  originCell: { row: number; col: number };
  /** Rotation about Z, applied around the anchor hole. */
  rotation: 0 | 90 | 180 | 270;
}

/** The assembled SKU a customer buys: one Mount + >=1 AttachmentPlacement. */
export interface Module {
  /** Auto-generated UUID-ish id. Stable across edits. */
  id: string;
  /** User-supplied display name (or migrator-generated). */
  name: string;
  mount: Mount;
  /** At least one. */
  attachments: AttachmentPlacement[];
  /** Set to true when collision validation was deferred per FR-282. */
  validatedCollisions?: false;
  /** ISO 8601 timestamp; updated on every save. */
  updatedAt?: string;
}

export interface SingleSlot {
  kind: 'single';
  /** References Module.id. */
  moduleId: string;
  /** [0, 360); 0 = front buckle, +90 = right hip, etc. */
  angleDeg: number;
}

export interface GroupSlot {
  kind: 'group';
  /** Group display label, e.g. "E-Collar Holster". */
  label: string;
  /** Optional group description. */
  groupDescription?: string;
  /** References Module.ids; user picks one at view/buy time. */
  candidateModuleIds: string[];
  angleDeg: number;
}

/** Discriminated union of slot types on a Belt. */
export type Slot = SingleSlot | GroupSlot;

/**
 * The top-level config a user designs. Replaces the existing `Loadout`
 * type in `loadouts.ts`.
 */
export interface Belt {
  /** Stable slug; used in URLs and as the lookup key. */
  slug: string;
  /** Display name. */
  name: string;
  /** Marketing tagline (kept from existing Loadout). */
  tagline?: string;
  /** Long description (kept from existing Loadout). */
  description?: string;
  /**
   * Belt strap height in mm — the vertical dimension of the belt strap.
   * (Historically named `width`; the field is the strap's height, not
   * its length. Bundled mounts exist for 38 (1.5" duty) and 52 (2" duty);
   * any positive number is accepted so users can spec custom belts, but
   * mount compatibility still requires an exact match.)
   */
  width: number;
  /** Compatible third-party belt straps. */
  beltProducts?: Product[];
  /** Modules placed at angles around the belt. */
  slots: Slot[];
  /** ISO 8601 timestamp; updated on every save. */
  updatedAt?: string;
}

/** The wire format for file export, file import, and share-URL encoding. */
export interface ExportBundle {
  /** Bumped on every breaking schema change; migration chain handles older versions. */
  schemaVersion: number;
  /** Modules included in this bundle. */
  modules: Module[];
  /** Belts included in this bundle. */
  belts: Belt[];
}

/**
 * Transient (UI-only; never persisted) — what the user selects when
 * reviewing an import.
 */
export interface ImportSelection {
  modules: Array<{
    module: Module;
    /** Whether to import this entry. */
    selected: boolean;
    /** Conflict resolution if a slug/id collision exists. */
    conflict?: 'replace' | 'skip' | 'save-as-new';
  }>;
  belts: Array<{
    belt: Belt;
    selected: boolean;
    conflict?: 'replace' | 'skip' | 'save-as-new';
  }>;
}

/** Result for a single entry after import attempt (FR-556). */
export interface ImportEntryResult {
  name: string;
  success: boolean;
  error?: string;
}
