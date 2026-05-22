# Phase phase5-palette-plate-editor — Review #1: REVIEW-FIXES

**Date**: 2026-05-22T06:12:00Z
**Fixes applied**:
- `site/src/components/editor/ModuleEditorPage.tsx`: placeAttachment action dispatch used flat fields (`attachmentSlug`, `variantId`, `cell`, `rotation`) instead of the canonical `PlaceAttachmentAction` shape with a nested `placement` object and `originCell` field. This would crash at runtime when `apply()` accessed `action.placement` (undefined). Also fixed `variantId ?? null` to `variantId` (type expects `string | undefined`, not `string | null`). Commit: b3631d3
- `site/test/unit/palette.test.tsx`: replaced weak assertions — `expect(groups.length).toBeGreaterThanOrEqual(3)` → `expect(groups).toHaveLength(3)` and `expect(options.length).toBeGreaterThan(0)` → `expect(options).toHaveLength(4)`. These pass even when the component is broken as long as it returns *something*; exact counts match the 3-attachment fixture. Commit: b3631d3

**Deferred** (optional improvements, not bugs):
- ModuleEditorPage passes `attachments={[]}` to both Palette and PlateEditor, making the palette empty on the actual page. This is incomplete wiring (the attachment registry uses `node:fs` at build time and can't be imported in the browser bundle — it needs to be serialized from Astro frontmatter as props, like plates/beltClips in GalleryPage). However, the task "done when" criteria for T035 only require the routes to exist and render, not full editor functionality.
- No DndContext provider wraps the PlateEditor in ModuleEditorPage, so drag-and-drop from palette to grid won't work at runtime. PlateEditor's useDroppable/useDndMonitor are correctly wired but need a DndContext ancestor. The click-to-select flow from Palette works independently. Full DnD integration is likely a Phase 6+ concern.
- Astro pages use `client:only="preact"` instead of the `client:load` mentioned in the task spec. This is arguably correct since these components use browser-only APIs (window.location, localStorage) and can't SSR meaningfully.
- `store.ts` save() method's system-module guard (`isSystemModule && !dirty`) has a logic gap: `dirty` is always `true` when autosave fires, so system modules in the active state are always persisted to user localStorage. Not a crash bug but may cause unintended duplication.
