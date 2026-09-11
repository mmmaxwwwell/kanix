# Handoff: make the interactive belt editor usable + create-your-own-belt flow

**Goal:** Make the interactive belt editor at `/belt-editor/` actually work as
a drag-and-drop "create your own belt" experience.

## Where things stand

The belt editor at `/belt-editor/` (in `site/`) has all its logic already
coded but was never given CSS, so when it hydrates it renders as unstyled
text with slot dots scattered across the page. See the two most-recent
commits in this branch — they fixed the hydration crash
(`preact({ compat: true })` in `astro.config.mjs`) and the `unknown.stl` 404
+ duplicate-key bug in `site/src/lib/editor/loadout-bridge.ts`. Load
`/belt-editor/` in the dev server (`nix develop && cd site && npm run dev`)
and click any belt in the Gallery to see the current broken state.

The interactive editor was recently removed from `/loadouts/[slug]/` pages
(they now show only the static SSR `BeltLayoutPanel.astro`). Do not re-add
it there — those pages are read-only previews. All editor work happens on
`/belt-editor/`.

## What the editor is supposed to do

- **Belt** = a strap-height (`width` field, mm — recently loosened from
  `38|52` enum to `number`) with a list of `Slot[]` at angles around a
  circle.
- **Slot** = a `Module` placed at an angle (`kind: 'single'`) or a
  "pick one of N modules" group (`kind: 'group'`).
- **Module** = one `Mount` (Plate or BeltClip) + one or more
  `AttachmentPlacement[]`.
- **Attachment** = a 3D-printed accessory with bolt holes. Multiple
  attachments can share a plate as long as ≥2 of each attachment's holes
  align with plate holes within ±0.5mm (see `site/src/lib/editor/snap.ts`,
  this is the "lock it in" rule).

Types live at `site/src/lib/editor/types.ts`. Snap validation is in
`snap.ts`. Persistence + undo/redo store: `site/src/lib/editor/store.ts` and
`actions.ts`.

## What actually needs to be built

1. **CSS for the editor.** Files:
   `site/src/components/editor/BeltEditor.tsx`, `PlateEditor.tsx`,
   `ModuleLibraryPanel.tsx`, `Gallery.tsx`, `GalleryPage.tsx`,
   `Palette.tsx`. They emit classes like `belt-editor`,
   `belt-editor__library`, `belt-editor__canvas`, `belt-editor-svg`,
   `belt-editor-slots`, `belt-slot`, `plate-editor`, `plate-cell`,
   `module-library-panel`, `gallery__card`, etc. — but the only stylesheet
   is `site/src/styles/global.css` (14 lines, no editor rules). Repo uses
   Tailwind v4; you can either write utility classes into the tsx or add a
   component-CSS block to `global.css`.

   Critical layout bug to fix while you're in there:
   `.belt-editor__canvas` needs `position: relative; max-width: 400px;
   aspect-ratio: 1/1`, because `BeltEditor.tsx:394-402` positions slot dots
   at `left: ${pos.x}%; top: ${pos.y}%;` where `pos.x` is a 0–100 viewBox
   coordinate. Without the constraint those percentages resolve against a
   full-width canvas and dots fly across the page.

2. **Fix the `Cannot read properties of null (reading 'holes')` crash.**
   Reproduce: open `/belt-editor/`, click any belt tile. The
   hardware-total computation in `site/src/lib/editor/hardware-list.ts` is
   the likely site (it walks `module.attachments`, looks up each in an
   `attachmentRegistry` Map). Modules bridged from legacy loadouts (see
   `site/src/lib/editor/loadout-bridge.ts`) synthesize modules with empty
   `attachments: []`, so any code that assumes `attachments[0]` or reaches
   into an attachment record without a null check will explode. Trace the
   actual stack, fix the null path.

3. **"Create your own belt" end-to-end user flow.** The pieces exist; wire
   them together and prove they work:
   - `/belt-editor/` → click "New Belt" → dialog collects belt height
     (already parametric: 38/52 chips + custom mm input, see
     `Gallery.tsx:381-450`)
   - Belt opens in editor with empty circular canvas + module library
     sidebar
   - User clicks "New Module" → picks mount type/grid/thickness → module
     lands in library
   - User drags module onto the circular belt → angle prompt appears
     (`AnglePrompt.tsx`) → confirm → slot placed
   - User opens a module → PlateEditor grid → drags attachments from
     Palette onto cells → snap validation shows red/green dots → save
   - `store.save()` persists to localStorage

4. **Definition of done**: from `/belt-editor/`, a user can create a new
   belt, create a new module with an attachment, place the module on the
   belt at a chosen angle, save, reload, and see it come back. Zero
   console errors. The rendered UI must be visually coherent — belt circle
   at ~400px, slot dots hugging the ring, module library as a compact
   sidebar, drag preview visible.

## What NOT to do

- Do not touch `packaging/`, `parts/`, `scad/`, `api/`, `admin/`,
  `customer/`, or `site/src/pages/loadouts/[slug].astro`. Scope is
  `/belt-editor/` only.
- Do not add auto-memory files (see repo `CLAUDE.md`: no per-machine memory
  in this repo — subsystem knowledge goes in a `CLAUDE.md`).
- Do not rewrite the data model. `Belt`, `Module`, `Mount`,
  `AttachmentPlacement` are load-bearing across
  `site/src/data/loadouts.ts`, `plates.ts`, `belt-clips.ts`,
  `attachments.ts`, and the SSR `BeltLayoutPanel.astro`. Extend, don't
  rename.
- Do not skip proof: repo has a strict "no silent skips" rule (see
  `CLAUDE.md` → "No silent skips. Ever."). Run `scripts/ci-local.sh`
  before you claim done and read `test-logs/ci-local/summary.json`. Add a
  Playwright e2e test that exercises the create-belt → save → reload flow;
  it belongs under `site/tests/e2e/`.

## Fast orientation commands

```bash
nix develop
cd site && npm run dev            # dev server, usually port 4321
# In another shell:
npx playwright test --headed      # existing e2e tests (site/tests/e2e/*.spec.ts)
```

Read these first for context:
`site/src/components/editor/BeltEditor.tsx`, `PlateEditor.tsx`,
`Gallery.tsx`, `GalleryPage.tsx`, `site/src/lib/editor/store.ts`,
`snap.ts`, `types.ts`. The existing e2e specs under `site/tests/e2e/`
(search for `W-USER-`) document the intended interactions.
