import { attachments as rawAttachments } from './attachments';
import { loadHoles } from '../lib/build-helpers/load-holes';
import type {
  Attachment as EditorAttachment,
  AttachmentVariant,
} from '../lib/editor/types';

/**
 * Build-time adapter that transforms the authored attachment catalog
 * (`site/src/data/attachments.ts`) into the editor's `Attachment` shape,
 * populating `holes` from each SCAD's `<name>.holes.json` sidecar.
 *
 * Called at build time (Astro SSG) — never at runtime in the browser.
 * The `kanix-plate` entry is skipped because that slug is authored in
 * `attachments.ts` for cataloging but is modeled as a Mount, not an
 * Attachment, in the editor.
 *
 * Missing sidecars degrade gracefully to `holes: []` (with a build-time
 * warning from `loadHoles`), so a new attachment whose SCAD hasn't been
 * rendered yet won't break the site build.
 */

function sidecarPathForScad(scadFile: string): string {
  return scadFile.replace(/\.scad$/, '.holes.json');
}

function holesForScad(scadFile: string | undefined): EditorAttachment['holes'] {
  if (!scadFile) return [];
  const { holes } = loadHoles(sidecarPathForScad(scadFile));
  return holes;
}

export const editorAttachments: EditorAttachment[] = rawAttachments
  .filter((a) => a.slug !== 'kanix-plate')
  .map((a): EditorAttachment => {
    const holes = a.noModel ? [] : holesForScad(a.scadFile);

    let variants: AttachmentVariant[] | undefined;
    if (a.genericVariants) {
      variants = a.genericVariants.groups.flatMap((g) =>
        g.options.map((o): AttachmentVariant => ({
          id: o.id,
          label: o.label,
          stlFile: o.stlFile ?? '',
          holes: holesForScad(o.scadFile),
        })),
      );
    }

    return {
      slug: a.slug,
      name: a.name,
      description: a.description,
      category: a.category,
      scadFile: a.scadFile ?? '',
      stlFile: a.stlFile ?? '',
      holes,
      products: a.products ?? [],
      variants,
      noModel: a.noModel ? (true as const) : undefined,
    };
  });
