# Kanix Loadouts — Source

This file is the **authoring source** for the loadouts shown at
`/loadouts/<slug>/` on the Kanix site. The actual data file the site reads
from is [site/src/data/loadouts.ts](site/src/data/loadouts.ts).

**Workflow:** edit this markdown, then ask Claude to regenerate
`loadouts.ts` from it. The markdown is *only* read by humans and AI — there
is no build-time parser. The TypeScript file is what the site renders.

---

## Instructions for Claude (regeneration protocol)

When the user asks to "regenerate the loadouts" (or similar), do this:

1. **Read this file end-to-end first** — every section below is part of one
   coherent dataset.
2. **Validate attachment slugs against
   [site/src/data/attachments.ts](site/src/data/attachments.ts).** Every
   slug listed under a loadout's "Modules" must exist in the `attachments`
   export (or `comingSoonAttachments`). If one is missing, stop and ask —
   don't invent or fuzzy-match.
3. **Generate `loadouts.ts`** by translating each `## Loadout: …` section
   into **two parallel shapes**:
   - A **legacy `Loadout` object** (powers `/loadouts/<slug>/` detail pages,
     print lists, product sections, kit pricing).
   - A set of **editor `Belt` + `Module` records** (powers the interactive
     belt editor at `/belt-editor/` — top-down belt visualization, snap
     math, collision detection). Types are defined in
     `site/src/lib/editor/types.ts`.

   Preserve order — the order in this file is the order of the cards on the
   homepage and the order of presets in the belt editor gallery.

### Part A — Legacy `Loadout[]`

4. **Map fields exactly:**
   - `### Slug` → `slug`
   - `### Name` → `name`
   - `### Tagline` → `tagline`
   - `### Description` → `description` (single paragraph; collapse any
     line breaks into spaces)
   - `### Belt` → `belt` (must be `'1.5"'` or `'2"'`)
   - `### Belt note` → `beltNote`
   - `### Belt product` → `beltProduct` (optional). Two lines:
     - Line 1: the product name.
     - Line 2: the Amazon URL.
     Omit this whole field for loadouts that don't use a duty belt (e.g.
     Freeform, which mounts via belt clips on a regular pants belt).
   - `### Modules` → `modules` array. Each line has this form:
     `- slug [mount-stl-filename] {variant=id} — note`
     Each line becomes `{ slug, plate, variant, note }`. The `[…]` block is
     the mount STL filename (a plate or belt clip — see *Mount references*
     below). The `{variant=id}` block is optional and references a
     `VariantOption.id` under the attachment's variants (e.g. the
     carabiner-clip's `small` / `large` / `strong`).
     - For **multiple module instances on one plate** (e.g. two carabiner
       clips on a 2×3 plate), use a comma-separated list:
       `{variant=tiny,small}` → emits `variant: ["tiny", "small"]`. The
       module-list row shows each variant as its own chip; the plate is
       still printed once; each variant's STL is added to the print list.
     - **Angle on the belt** is specified as its own brace block
       `{angle=NN}` placed alongside (and separate from) any `{variant=…}`
       block — order of the two blocks doesn't matter. Keeping it
       separate avoids ambiguity with the comma-separated multi-variant
       form. The angle is **degrees clockwise from the buckle (front
       center) as seen from above the wearer**: `0` = directly in front
       (over the buckle), `+90` = right hip, `-90` (or `270`) = left
       hip, `180` = small of back. Modules without an angle are omitted
       from the top-down belt visualization. The hands-free BioThane
       heel lead and other `noModel` accessories that loop around the
       belt generally should not get an angle — they don't have a fixed
       position.
     The em-dash `—` separates the metadata from the note; if there is
     no note, omit the em-dash.
   - **The `[…]` bracket is optional** for modules that don't bolt to a
     mount — today that's only the BioThane heel lead (`noModel: true`),
     which loops around the belt directly. Write the line as just
     `- slug — note` (no brackets).
   - **"Pick one of" groups** — when the user picks among several modules
     (e.g. an e-collar holster that depends on the receiver they own),
     write a multi-line block like this:
     ```
     - group "E-Collar Holster" [plates/kanix_plate_3x3_52x6.5.stl] {angle=90} — note
         description: One-paragraph description shown on the group card.
         choices: mini-educator-holder, dogtra-200ncpt-202c-arc-holder, dogtra-280x-arcx-holder
     ```
     The `{angle=…}` block on a group is optional and positions the
     group's single shared mount on the belt visualization.
     The first line has a leading `group "<label>"` (in quotes) instead
     of a slug. The two indented sub-lines are required: `description:`
     and `choices: comma,separated,slugs`. The mount in brackets is still
     printed once; the modules inside the group are not added to the
     print list (the user picks one). All candidate modules' products
     surface in the bottom "Products for this loadout" section as a
     "Pick one of" cluster.

### Part B — Editor `Belt[]` + `Module[]`

5. **Generate `beltModules: EditorModule[]`** — one `Module` record per
   module line in every loadout. For "pick one of" groups, emit one
   `Module` per candidate slug (each with the group's shared mount).

   **ID convention:** `mod-<beltSlug>-<index>` where `<index>` is a
   zero-based counter across all modules in the loadout (including
   expanded group candidates). Example: the Pro loadout's first module
   is `mod-pro-0`, and a group with three candidates at index 3 produces
   `mod-pro-3`, `mod-pro-4`, `mod-pro-5`.

   **Field mapping per Module:**
   - `id` — `mod-<beltSlug>-<index>` (see above).
   - `name` — the attachment slug, optionally suffixed with variant info
     in parentheses. Single variant: `"flashlight-holster-c3 (38mm)"`.
     Multi-variant (comma-separated): `"carabiner-clip (small, small)"`.
     No variant: just `"waste-bag-dispenser"`.
   - `mount` — a `Plate` or `BeltClip` object derived from the bracketed
     STL path. Parse the filename to extract `grid`, `beltWidth`, and
     `thickness` (see *Mount references* below). Set `kind: 'plate'` for
     `plates/…` paths, `kind: 'belt-clip'` for `belt_clip_…` paths. Set
     `slug` to a kebab-cased short form (e.g. `"plate-3x2-38x5.3"`).
     Leave `name`, `scadFile` as empty strings and `holes`,
     `beltMountHoles` as empty arrays — the editor populates these at
     runtime from the attachment registry.
     For entries with **no mount** (e.g. `noModel: true` items), set
     `mount: null as any`.
   - `attachments` — an `AttachmentPlacement[]`. For a single-variant
     or no-variant entry, emit one placement:
     `{ attachmentSlug, variantId?, originCell: { row: 0, col: 0 }, rotation: 0 }`.
     For a multi-variant entry (`{variant=small,small}`), emit one
     placement per variant value, incrementing `col`:
     ```
     { attachmentSlug: "carabiner-clip", variantId: "small", originCell: { row: 0, col: 0 }, rotation: 0 },
     { attachmentSlug: "carabiner-clip", variantId: "small", originCell: { row: 0, col: 1 }, rotation: 0 },
     ```

6. **Generate `belts: Belt[]`** — one `Belt` record per `## Loadout: …`
   section.

   **Field mapping per Belt:**
   - `slug` — from `### Slug`.
   - `name` — from `### Name`.
   - `tagline` — from `### Tagline`.
   - `description` — from `### Description`.
   - `width` — `38` if `### Belt` is `1.5"`, `52` if `2"`.
   - `beltProducts` — `[{ name, url }]` from `### Belt product` (omit
     if no belt product).
   - `slots` — one `Slot` per module line (not per expanded group
     candidate). For a normal module line, emit a `SingleSlot`:
     `{ kind: 'single', moduleId: "mod-<slug>-<N>", angleDeg }`.
     For a "pick one of" group, emit a `GroupSlot`:
     `{ kind: 'group', label, groupDescription?, candidateModuleIds: [...], angleDeg }`.

   **Angle normalization:** negative angles from the markdown must be
   normalized to `[0, 360)` for the `angleDeg` field. Examples:
   `-45` → `315`, `-90` → `270`, `-135` → `225`. Entries without an
   `{angle=…}` block get `angleDeg: 0`.

### Part C — Imports, helpers, and validation

7. **Mount references.** The bracketed filename must be one of the
   already-generated STL paths under `site/public/models/`. A module's
   "mount" is the plate or belt clip it bolts to.
   - Plates (under `plates/`):
     - `plates/kanix_plate_2x2_38x5.3.stl`
     - `plates/kanix_plate_3x2_38x5.3.stl`
     - `plates/kanix_plate_4x2_38x5.3.stl`
     - `plates/kanix_plate_2x3_52x6.5.stl`
     - `plates/kanix_plate_2x3_52x12.stl`
     - `plates/kanix_plate_3x3_52x6.5.stl`
     - `plates/kanix_plate_3x3_52x12.stl`
     - `plates/kanix_plate_4x3_52x6.5.stl`
     - `plates/kanix_plate_4x3_52x12.stl`
   - Belt clips (no `plates/` prefix):
     - `belt_clip_2x2_38mm.stl`
     - `belt_clip_3x2_38mm.stl`
     - `belt_clip_3x3_38mm.stl`
   Validate every bracketed value against this list before writing
   `loadouts.ts`. If a value isn't on the list, stop and ask.
8. **Keep the `resolveLoadout()` helper and `ResolvedLoadoutModule` type
   in `loadouts.ts` unchanged** — they're consumed by the page template.
9. **Keep all other helpers unchanged** — `summarizeLoadoutPrintList()`,
   `totalLoadoutScrews()`, `collectLoadoutProducts()`, `plateLabel()`,
   `priceLoadout()`, and their associated types are consumed by page
   templates and must not be modified during a regeneration.
10. **Do not modify
   [site/src/data/attachments.ts](site/src/data/attachments.ts)** during a
   regeneration. Loadout slugs may reference entries in either
   `attachments` (the printable list) or `comingSoonAttachments` (e.g. the
   e-collar mounts). `resolveLoadout` falls back to `comingSoonAttachments`
   and the page renders those entries with a "Coming Soon" badge.
11. **Imports.** The file must import:
   - From `./attachments`: `attachments`, `comingSoonAttachments`, `type
     Attachment`, `type ComingSoonAttachment`.
   - From `../lib/editor/types`: `type Belt`, `type Module as
     EditorModule`, `type Slot`, `type SingleSlot`, `type GroupSlot`,
     `type Mount`, `type Plate`, `type BeltClip`, `type
     AttachmentPlacement`.
   It also defines backward-compatible aliases (`const modules =
   attachments; const comingSoonModules = comingSoonAttachments`) used by
   the legacy helpers.
12. **Run `cd site && npm run build`** (inside `nix develop`) after writing
   `loadouts.ts` to verify both the loadout detail pages and the belt
   editor build correctly.

### What does *not* belong in a loadout's module list

- **`kanix-plate`** — the plate is the substrate every accessory module
  bolts to. It's specified per-module via the bracketed plate reference,
  not as a module entry.
- **`belt-clip`** — same reasoning for loadouts that use belt clips
  instead of duty-belt plates. The clip is the substrate, encoded as the
  bracketed reference on each module entry.

If you want to *add* a new loadout, append a `## Loadout: …` section here
first, then regenerate. Don't edit `loadouts.ts` directly — it'll drift
from this file and the next regeneration will silently undo your change.

---

## Loadout: The Walker

### Slug

walker

### Name

The Walker

### Tagline

Hands-free for the daily neighborhood loop.

### Description

Three Kanix™ modules on a 1.5" duty belt plus a hands-free BioThane heel lead — the lead loops straight onto the belt so you never have to hold a leash on the daily loop. Wuben C3 flashlight stacks with a tiny attachment loop on one module, waste bags on another, two more attachment loops share the third. Light enough to disappear under everyday clothing.

### Belt

1.5"

### Belt note

A 1.5" duty belt is plenty for a light loadout and tucks under everyday clothing better than a 2" belt.

### Belt product

IDOGEAR SPORTS Tactical Ratchet Belt (1.5")
https://www.amazon.com/dp/B0FJDMN78R

### Modules

- flashlight-holster-c3 [plates/kanix_plate_3x2_38x5.3.stl] {variant=38mm} {angle=60} — Wuben C3 (38mm 2×2 variant) shares its 3×2 plate with a tiny attachment loop for clipping keys or a phone tether.
- carabiner-clip [plates/kanix_plate_3x2_38x5.3.stl] {variant=tiny} {angle=60} — Tiny attachment loop stacked on the C3's plate — clip your own carabiner, snap hook, or D-clip to it.
- quick-detach-biothane-heel-lead — BioThane lead, used here as a slip lead. Loops directly around the belt — no plate.
- waste-bag-dispenser [plates/kanix_plate_3x2_38x5.3.stl] {angle=-45}
- carabiner-clip [plates/kanix_plate_3x2_38x5.3.stl] {variant=small,small} {angle=20} — Two of the larger 1×2 attachment loops on one 3×2 plate — clip a second leash, water bottle, or anything that needs more than a tiny loop.

---

## Loadout: The Hiker

### Slug

hiker

### Name

The Hiker

### Tagline

Configured for trails, long days, and the unexpected.

### Description

Five Kanix™ modules on a 2" MOLLE belt for full-day outings where you might be hours from a vehicle: first aid kit, MK3 spray for off-leash encounters, Wuben C3 flashlight for dawn-and-dusk legs, waste bags, and an attachment loop for tethering keys or a second leash. Covers the terrain hazards (other dogs, wildlife, dim light) without weighing you down.

### Belt

2"

### Belt note

A 2" duty belt distributes weight better on long days and keeps the loadout from bouncing on technical terrain.

### Belt product

IDOGEAR SPORTS Tactical 2" Heavy-Duty MOLLE Belt
https://www.amazon.com/dp/B0G2PTBGF2

### Modules

- first-aid-kit-mount [plates/kanix_plate_3x3_52x6.5.stl] {angle=135} — Hours from a trailhead — first aid is non-negotiable.
- waste-bag-dispenser [plates/kanix_plate_3x3_52x6.5.stl] {angle=-45}
- mk3-canister-holder [plates/kanix_plate_3x3_52x6.5.stl] {angle=-90} — Off-leash dog encounters are most likely on shared trails.
- flashlight-holster-c3 [plates/kanix_plate_3x3_52x6.5.stl] {angle=90} — Dawn starts and dusk returns — bring real light.
- carabiner-clip [plates/kanix_plate_3x3_52x6.5.stl] {variant=tiny} {angle=30} — Tether keys, a multitool, or a second leash.

---

## Loadout: The Trainer

### Slug

trainer

### Name

The Trainer

### Tagline

A purpose-built marker-training rig for handlers running real reward-based programs.

### Description

Five Kanix™ modules on a 1.5" duty belt for people who train every day and are done improvising — pros doing 1:1 marker sessions, sport handlers prepping for trials, and dedicated owners working through structured plans with a real instructor. Clicker and Wilderdog treat pouch sit dominant-hand for sub-second reinforcement; waste bags, a dump pouch for the catch-all stuff, and a pair of attachment loops stay out of the way until you reach for them. A setup that stays put session after session instead of sliding around a soft training belt.

### Belt

1.5"

### Belt note

A 1.5" duty belt is plenty for a training loadout and tucks under everyday clothing better than a 2" belt.

### Belt product

IDOGEAR SPORTS Tactical Ratchet Belt (1.5")
https://www.amazon.com/dp/B0FJDMN78R

### Modules

- clicker-holder [plates/kanix_plate_3x2_38x5.3.stl] {angle=30} — Clicker on a 3×2 plate, dominant-hand side for fast marker work.
- treat-bag-mount [plates/kanix_plate_3x2_38x5.3.stl] {angle=75} — Wilderdog treat pouch — fastest possible reinforcement.
- waste-bag-dispenser [plates/kanix_plate_3x2_38x5.3.stl] {angle=-90}
- dump-bag-mount [plates/kanix_plate_3x2_38x5.3.stl] {angle=-45} — Catch-all storage — backup leash, wipes, treats refill, whatever else you pick up on a session.
- carabiner-clip [plates/kanix_plate_3x2_38x5.3.stl] {variant=small,small} {angle=130} — Two of the larger 1×2 attachment loops on one 3×2 plate — clip a second leash, water bottle, or anything that needs more than a tiny loop.

---

## Loadout: The Pro

### Slug

pro

### Name

The Pro

### Tagline

Everything The Trainer and The Walker carry, plus an e-collar and dump bag.

### Description

Seven Kanix™ modules on a 1.5" duty belt plus a hands-free BioThane heel lead — the lead loops directly onto the belt so both hands stay free for marker work, e-collar timing, and gear. Every Kanix™ module from The Trainer and The Walker, plus an e-collar holster for whichever receiver you run and a dump bag for the catch-all stuff. Clicker, treat pouch, e-collar, waste bags, C3 flashlight, dump bag, and two small attachment loops — one stacked on the clicker's 2×2 plate, one stacked on the C3's 2×2 plate, both filling the leftover 1×2 row. All on 3×2 38mm plates. You don't have to wear them all every day: each Kanix™ module is a hinged belt clip that snaps on and off in seconds without tools, so a Trainer-day kit becomes a Walker-day kit on the way out the door.

### Belt

1.5"

### Belt note

A 1.5" duty belt keeps the loadout compact even with the full Pro kit, and tucks under everyday clothing better than a 2" belt.

### Belt product

IDOGEAR SPORTS Tactical Ratchet Belt (1.5")
https://www.amazon.com/dp/B0FJDMN78R

### Modules

- clicker-holder [plates/kanix_plate_3x2_38x5.3.stl] {variant=38mm} {angle=22.5} — Clicker on the 38mm 2×2 variant of a 3×2 plate, dominant-hand side for fast marker work. Shares its 3×2 plate with a small attachment loop.
- carabiner-clip [plates/kanix_plate_3x2_38x5.3.stl] {variant=small} {angle=22.5} — Small attachment loop stacked on the clicker's plate — clip a second leash, water bottle, or anything that needs more than a tiny loop.
- treat-bag-mount [plates/kanix_plate_3x2_38x5.3.stl] {angle=45} — Wilderdog treat pouch — fastest possible reinforcement.
- group "E-Collar Holster" [plates/kanix_plate_3x2_38x5.3.stl] {angle=67.5} — Pick the holster that matches the e-collar receiver you already own.
    description: Pick the holster that matches the e-collar receiver you already own. On a 1.5" duty belt the holster's 3×3 hole pattern mounts to a 3×2 plate — the top row of holes is unused.
    choices: mini-educator-holder, dogtra-200ncpt-202c-arc-holder, dogtra-280x-arcx-holder
- waste-bag-dispenser [plates/kanix_plate_3x2_38x5.3.stl] {angle=90}
- dump-bag-mount [plates/kanix_plate_3x2_38x5.3.stl] {angle=-157.5} — Catch-all storage — backup leashes, wipes, extras you pick up on a session.
- quick-detach-biothane-heel-lead {angle=-146.25} — BioThane lead, used as a heel/slip lead. Loops directly around the belt — no plate.
- flashlight-holster-c3 [plates/kanix_plate_3x2_38x5.3.stl] {variant=38mm} {angle=-135} — Wuben C3 (38mm 2×2 variant) shares its 3×2 plate with a small attachment loop for clipping keys or a phone tether.
- carabiner-clip [plates/kanix_plate_3x2_38x5.3.stl] {variant=small} {angle=-135} — Small attachment loop stacked on the C3's plate — clip your own carabiner, snap hook, or D-clip to it.
