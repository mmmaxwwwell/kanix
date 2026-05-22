import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import type { HoleSpec } from '../editor/types';

/** Raw shape of a `<model>.holes.json` sidecar produced by extract-holes.sh. */
interface HolesFile {
  model: string;
  anchors: Array<{
    name: string;
    x: number;
    y: number;
    z: number;
    normal: [number, number, number];
    boltSize: string;
  }>;
}

/**
 * Load a `.holes.json` sidecar and split its anchors into two sets:
 *  - `holes`: anchors whose name starts with `bolt_` (attachment-mount holes)
 *  - `beltMountHoles`: anchors whose name starts with `belt_` (belt-securing holes)
 *
 * Called at build time (Astro SSG) — never at runtime in the browser.
 * Returns empty arrays if the sidecar file hasn't been generated yet.
 */
export function loadHoles(holesJsonPath: string): {
  holes: HoleSpec[];
  beltMountHoles: HoleSpec[];
} {
  const thisDir = dirname(fileURLToPath(import.meta.url));
  const repoRoot = resolve(thisDir, '..', '..', '..', '..');
  const abs = resolve(repoRoot, holesJsonPath);

  if (!existsSync(abs)) {
    console.warn(`[load-holes] Missing sidecar: ${holesJsonPath} — returning empty holes`);
    return { holes: [], beltMountHoles: [] };
  }

  const raw: HolesFile = JSON.parse(readFileSync(abs, 'utf-8'));

  const holes: HoleSpec[] = [];
  const beltMountHoles: HoleSpec[] = [];

  for (const a of raw.anchors) {
    const spec: HoleSpec = {
      name: a.name,
      x: a.x,
      y: a.y,
      z: a.z,
      normal: a.normal,
      boltSize: a.boltSize,
    };
    if (a.name.startsWith('belt_')) {
      beltMountHoles.push(spec);
    } else {
      holes.push(spec);
    }
  }

  return { holes, beltMountHoles };
}
