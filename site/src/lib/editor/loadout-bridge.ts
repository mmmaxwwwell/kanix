/**
 * Bridge: converts a legacy Loadout into the editor's Belt + Module[]
 * types so BeltLayoutPanel.astro can render both legacy loadout pages
 * and new editor-created belts from the same component.
 *
 * Also produces a display-info map for SSG rendering (page links, STL
 * preview paths) that the editor types don't carry.
 */
import type { Loadout, LoadoutModule } from '../../data/loadouts';
import { resolveLoadout } from '../../data/loadouts';
import type { Belt, Module, Slot, SingleSlot, GroupSlot, Mount } from './types';

/** Display info per module ID, used by BeltLayoutPanel for SSG rendering. */
export interface ModuleDisplayInfo {
  href?: string;
  stlFile?: string;
}

export interface LoadoutBridgeResult {
  belt: Belt;
  modules: Module[];
  /** Maps module ID → display info (hrefs, STL preview paths). */
  displayMap: Record<string, ModuleDisplayInfo>;
}

/** Convert a Loadout belt-size string to the editor's numeric width. */
function beltWidth(belt: string): 38 | 52 {
  return belt === '2"' ? 52 : 38;
}

/**
 * Create a stable synthetic module ID from a loadout module entry.
 * Uses the slug + index to produce deterministic IDs. Index is required
 * because a loadout can list the same slug twice (e.g. two carabiner-clips
 * at different angles); without the index they'd collide as duplicate keys
 * in the editor's module map.
 */
function syntheticModuleId(entry: LoadoutModule, index: number): string {
  if (entry.choices && entry.choices.length > 0) {
    return `loadout-group-${index}`;
  }
  return `loadout-${entry.slug ?? 'entry'}-${index}`;
}

/**
 * Convert a legacy Loadout into the editor data model.
 *
 * The resulting Module[] are minimal stubs sufficient for
 * BeltLayoutPanel rendering (name + mount.stlFile). They are NOT
 * suitable for collision validation or hardware-list generation
 * (those need real HoleSpec data from the SCAD pipeline).
 */
export function loadoutToBelt(
  loadout: Loadout,
  baseUrl: string,
): LoadoutBridgeResult {
  const resolved = resolveLoadout(loadout);
  const modules: Module[] = [];
  const slots: Slot[] = [];
  const displayMap: Record<string, ModuleDisplayInfo> = {};
  const width = beltWidth(loadout.belt);

  for (let i = 0; i < resolved.length; i++) {
    const entry = resolved[i];

    if (entry.kind === 'group') {
      // Group slot: "pick one of" entries
      const candidateIds: string[] = [];
      for (let ci = 0; ci < entry.candidates.length; ci++) {
        const c = entry.candidates[ci];
        const modId = `loadout-group-${i}-candidate-${ci}`;
        candidateIds.push(modId);

        const stlFile = 'stlFile' in c.module ? (c.module.stlFile ?? undefined) : undefined;
        // Empty string when neither plate STL nor module STL is available (e.g.
    // noModel attachments like the heel lead). BeltLayoutPanel treats an
    // empty stl as "no preview" and shows an N/A tile — an "unknown.stl"
    // placeholder would trigger a 404 on the STLLoader fetch instead.
    const mountStl = entry.plate ?? stlFile ?? '';

        modules.push({
          id: modId,
          name: c.module.name,
          mount: {
            kind: 'plate',
            slug: `bridge-mount-${modId}`,
            name: `Mount for ${c.module.name}`,
            grid: '3x3',
            thickness: 6.5,
            beltWidth: width,
            scadFile: '',
            stlFile: mountStl,
            holes: [],
            beltMountHoles: [],
          } satisfies Mount,
          attachments: [],
        });

        const href = `${baseUrl}${c.kind === 'coming-soon' ? 'coming-soon' : 'modules'}/${c.module.slug}/`;
        displayMap[modId] = { href, stlFile };
      }

      const angleDeg = typeof entry.angle === 'number' ? entry.angle : 0;
      const groupSlot: GroupSlot = {
        kind: 'group',
        label: entry.groupLabel,
        groupDescription: entry.groupDescription,
        candidateModuleIds: candidateIds,
        angleDeg,
      };
      slots.push(groupSlot);
      continue;
    }

    // Single module entry
    const mod = entry.module;
    const modId = syntheticModuleId(loadout.modules[i], i);
    const stlFile = 'stlFile' in mod ? (mod.stlFile ?? undefined) : undefined;
    // Empty string when neither plate STL nor module STL is available (e.g.
    // noModel attachments like the heel lead). BeltLayoutPanel treats an
    // empty stl as "no preview" and shows an N/A tile — an "unknown.stl"
    // placeholder would trigger a 404 on the STLLoader fetch instead.
    const mountStl = entry.plate ?? stlFile ?? '';

    // Handle variant entries (may produce multiple instances on one plate)
    const variantIds: Array<string | undefined> =
      'genericVariants' in mod && mod.genericVariants && entry.variant
        ? Array.isArray(entry.variant)
          ? entry.variant
          : [entry.variant]
        : [undefined];

    for (let vi = 0; vi < variantIds.length; vi++) {
      const vid = variantIds[vi];
      const suffix = variantIds.length > 1 ? `-v${vi}` : '';
      const thisId = `${modId}${suffix}`;

      let name = mod.name;
      let variantStl = stlFile;
      if (vid && 'genericVariants' in mod && mod.genericVariants) {
        for (const g of mod.genericVariants.groups) {
          if (g.label === 'Belt size') continue;
          const opt = g.options.find((o) => o.id === vid);
          if (opt) {
            name = `${mod.name} (${opt.label})`;
            if (opt.stlFile) variantStl = opt.stlFile;
            break;
          }
        }
      }

      // Mount slug is derived from the plate STL so every loadout entry
      // sharing the same plate at the same angle collapses into a single
      // bubble in BeltLayoutPanel (its cluster key is `mount:<slug>:<angle>`).
      // Without this, two attachments on the same plate (e.g. C3 + tiny loop)
      // would each get their own bubble and trace to the belt.
      const mountSlug = mountStl
        ? `bridge-plate-${mountStl}`
        : `bridge-mount-${thisId}`;

      modules.push({
        id: thisId,
        name,
        mount: {
          kind: 'plate',
          slug: mountSlug,
          name: `Mount for ${name}`,
          grid: '3x3',
          thickness: 6.5,
          beltWidth: width,
          scadFile: '',
          stlFile: mountStl,
          holes: [],
          beltMountHoles: [],
        } satisfies Mount,
        attachments: [],
      });

      const href = `${baseUrl}${entry.kind === 'coming-soon' ? 'coming-soon' : 'modules'}/${mod.slug}/${vid ? `#${vid}` : ''}`;
      displayMap[thisId] = { href, stlFile: variantStl };

      if (typeof entry.angle === 'number') {
        const singleSlot: SingleSlot = {
          kind: 'single',
          moduleId: thisId,
          angleDeg: entry.angle,
        };
        slots.push(singleSlot);
      }
    }
  }

  const belt: Belt = {
    slug: loadout.slug,
    name: loadout.name,
    tagline: loadout.tagline,
    description: loadout.description,
    width,
    slots,
  };

  return { belt, modules, displayMap };
}
