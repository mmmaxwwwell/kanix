/**
 * Build-time loader for the generated `*.strap.json` artifacts produced by
 * `scripts/gen-straps.mjs`. Read by `StrapDiagram.astro` during SSG — never in
 * the browser. Returns `undefined` for products without a generated artifact
 * (e.g. a collar whose geometry isn't spec'd yet), so callers degrade
 * gracefully.
 *
 * Uses Vite's `import.meta.glob` to inline the artifacts at bundle time. This
 * is bundler-safe: unlike a runtime `readFileSync(import.meta.url …)` (whose
 * resolved path differs between the dev server and the bundled SSR build, so
 * the panel silently vanished in production), the glob is resolved by Vite
 * against the source tree and the JSON is baked into the build output.
 */

import type { StrapRender } from "./model.ts";

/** Shape of a `<slug>.strap.json` artifact. */
export interface StrapArtifact {
  slug: string;
  /** True for made-to-measure products (diagram is labelled "example size"). */
  exampleSize: boolean;
  /** One entry per length / size variant. */
  variants: StrapRender[];
}

// Eagerly import every generated artifact. The keys are paths relative to this
// module, e.g. "../../data/straps/standard-leash.strap.json".
const artifacts = import.meta.glob<StrapArtifact>("../../data/straps/*.strap.json", {
  eager: true,
  import: "default",
});

// Index by slug for lookup.
const bySlug = new Map<string, StrapArtifact>();
for (const [path, artifact] of Object.entries(artifacts)) {
  const slug = path.replace(/^.*\//, "").replace(/\.strap\.json$/, "");
  bySlug.set(slug, artifact as StrapArtifact);
}

/** Load the strap artifact for a product slug, or undefined if none exists. */
export function loadStrap(slug: string): StrapArtifact | undefined {
  return bySlug.get(slug);
}
