# Kanix Bespoke Lines (Collars, Leashes, Heel Leads, Straps) — Source

This file is the **authoring source** for the bespoke BioThane product
lines advertised at `/lines/<slug>/` and `/gear/<slug>/` on the Kanix
site. The data file the site reads is
[site/src/data/bespoke.ts](site/src/data/bespoke.ts); the line spine is
[lines.md](lines.md) → [site/src/data/lines.ts](site/src/data/lines.ts).

**Workflow:** edit this markdown, then regenerate `bespoke.ts` from it.
Markdown is the human-readable intent; the TypeScript file is what the
site renders. (Mirrors the `loadouts.md` → `loadouts.ts` pattern.)

These are **physical goods Kanix makes and sells** — *not* downloadable,
open-source STLs. Do not apply the CC-BY-NC-ND / "print it yourself"
framing used for the 3D-printed Belt System line.

The five bespoke lines here (Leashes, Heel Leads, Flat Collars, Martingale
Collars, E-Collar Straps) are lines 2–6 of the six-line product spine. The
Belt System (line 1) is the printed/open-source family and lives in
`loadouts.md` + `attachments.ts`.

---

## Shared spec (every bespoke line)

- **Material:** BioThane, sourced from **buckleguy.com**.
- **Collars & straps:** ship with a **quick-release buckle** and are
  **adjustable a couple inches tighter** than the nominal neck size.
- **Leashes & heel leads:**
  - Terminate in a **swivel carabiner**
    ([1305TN-D, black](https://www.alibaba.com/product-detail/Swivel-carabiner-1305TN-D-in-black_1600450676860.html)).
  - The carabiner is **engraved with the Kanix wordmark/logo** (same brand
    engrave the [packaging/carabiner/](packaging/carabiner/) generator
    produces).
  - Assembled with **8 Chicago screws**
    ([B0FMKHYHX8](https://www.amazon.com/dp/B0FMKHYHX8)).

## Made-to-measure: fabrication output

Every bespoke line is a **measurements-in → artifacts-out** generator
(sibling to the `packaging/` generators):

1. Customer enters measurements (neck size, leash/heel length, receiver
   dimensions).
2. The generator emits **cut length(s)** of BioThane and a **hole
   template** (Chicago-screw / hardware hole positions) for every piece.

### Implemented: `packaging/leash-jigs/` (jigs + build sheets)

The jig + build-instruction generator exists at
[packaging/leash-jigs/](packaging/leash-jigs/) (`npm run generate` →
`output/`, also run by [packaging/build-all.sh](packaging/build-all.sh)).
Per product/variant it emits:

- **printable hole-punch jig STLs** (`output/jigs/`) — each jig composes the
  shared **4-hole-square primitive** in
  [scad/lib/leash-jig.scad](scad/lib/leash-jig.scad) (`square_rows`,
  `end_square_rows`, `inset_square_rows`), so the printed jig and the
  website's schematic share one source of truth for the square. A loop jig is
  two squares (end + `inset"`); the buckle jig is one square.
- **build sheets** (`output/instructions/`) — cut length, jigs to print,
  punch/fold/screw steps, hardware list.

Both the build sheets and the on-page **"How it's built"** section
([site/src/components/BuildInstructions.astro](site/src/components/BuildInstructions.astro))
are rendered from the same computed source
([site/src/lib/strap/instructions.ts](site/src/lib/strap/instructions.ts)),
so they cannot drift.

**Length convention** (parametric, anchored on the measurement):

- **Leashes/heel leads** — the intended length is measured **carabiner tip →
  the opposite end's jig center** (a handle-loop or carabiner fold center). A
  "2 ft" standard leash is exactly 2 ft tip-to-center.
- **Collars** — the intended measurement is the **neck circumference**
  (centerline the strap wraps); cut length adds the buckle wrap and the
  adjustment fold-back.

All feature positions, cut lengths, and hole patterns are computed in
[site/src/lib/strap/model.ts](site/src/lib/strap/model.ts) — no baked
coordinates.

## Parts catalog & cost-analysis generator

Parts, BOMs, and costing live in a shared, self-contained set of node
packages under [`parts/`](parts/) (sibling to `packaging/`), each with its
own `package.json` + `flake.nix`. There is **one shared catalog**, not a
package per line:

- **[`parts/parts-catalog/`](parts/parts-catalog/)** (public) — the single
  source of truth for **every part Kanix buys** (each rivet and rivet half,
  each Chicago-screw side, the NFC tag, a foot of BioThane by width, every
  carabiner/buckle, M5 hardware, filament) with its `id`, `unit`
  (each/foot/gram), `source`, `supplier`, an example public listing, and an
  **example price**. Plus one **BOM per product/variant** (`boms.js`) keyed
  to the `bespoke.ts` / `attachments.ts` product slugs. Part `id`s match the
  `bespokeParts` catalog in `bespoke.ts` (this package is the superset that
  adds `unit` + example price + belt-system parts).
- **[`parts/cost-analysis/`](parts/cost-analysis/)** (generator) — consumes
  the catalog (`npm run generate` → `./output/`), computes
  `Σ(quantity × unit cost)` per unit, and emits cost analyses (JSON +
  readable report). Same input → artifact pattern as the `packaging/`
  generators. Computed costs are **generated, never hand-maintained**.

### The secrecy contract (real costs never in this repo)

Every catalog part carries only an **example price** — safe to publish; the
public cost calculator uses it. Our **real** costs, real suppliers/SKUs,
MOQs, lead times, and ordering notes live in a **separate private package**
keyed by the same part `id`s. The generator runs in **EXAMPLE mode** by
default and flips to **REAL mode** only when the private package resolves
(`$KANIX_PRIVATE_COSTS` or a sibling `parts/parts-costs-private/`
checkout); REAL-mode output is git-ignored so real numbers are never
committed. Full contract:
[`parts/cost-analysis/PRIVATE-COSTS.md`](parts/cost-analysis/PRIVATE-COSTS.md).

### Parts (example prices in the catalog; real costs are private)

| Part id | Source | Unit |
|---------|--------|------|
| `biothane-strap` | buckleguy.com | per foot (19 mm / 25 mm variants) |
| `swivel-carabiner-1305tn-d` (black, Kanix-engraved) | [alibaba 1600450676860](https://www.alibaba.com/product-detail/Swivel-carabiner-1305TN-D-in-black_1600450676860.html) | each |
| `double-ring` (hook point — two rings joined) | buckleguy.com | each |
| `chicago-screw` (+ `chicago-screw-post` / `-cap` sides) | [amazon B0FMKHYHX8](https://www.amazon.com/dp/B0FMKHYHX8) | each |
| `quick-release-buckle` (finish variants) | buckleguy.com | each |
| `cobra-buckle` (male + female pair, counted once) | buckleguy.com | each |
| `martingale-control-hardware` | buckleguy.com | each |
| `rapid-rivet` (+ `-post` / `-cap` sides) | buckleguy.com | each |
| `nfc-tag` (NTAG213) | amazon.com | each |
| `m5x10-button-head-cap-screw` | [amazon B08DS7XJN8](https://www.amazon.com/dp/B08DS7XJN8) | each |
| `m5-heat-set-insert` | amazon.com | each |
| `petg-filament` | amazon.com | per gram |

Per-line BOMs live in [`parts/parts-catalog/boms.js`](parts/parts-catalog/boms.js).

Per-line BOMs (which parts × how many) are listed under each line's
**Parts** heading below.

## Purchase flow

**Target:** configurator → Stripe checkout for made-to-measure
collars/straps; length selection for leashes/heel leads. Not built yet —
MVP pages carry a placeholder "Request yours" / "Configure" CTA and improve
incrementally.

---

The Leashes line is **four separate products** — a short Traffic Handle, a
Standard Leash (with a selectable 2 / 4 / 6 ft length), a hands-free
Cross-Body Leash (selectable 6 / 8 / 10 ft), and the hands-free Quick-Detach
Heel Lead. All are stock (not made to measure), BioThane, and finished with a
Kanix-engraved swivel carabiner and eight Chicago screws.

## Line: Leashes — Traffic Handle

### Slug
traffic-handle

### Line slug
leashes

### Name
Traffic Handle

### Tagline
A short close-control handle for keeping your dog tight at your side.

### Description
A roughly one-foot BioThane handle for close control — crossing a busy
street, threading a crowd, or working a reactive dog in tight quarters.
Grab it and your dog is right at your hip with no slack to manage. Swivel
carabiner engraved with the Kanix wordmark, eight Chicago screws. Waterproof
and odor-proof — wipes clean.

### Length
~1 ft

### Options
- BioThane color

### Parts
- biothane-strap (length × width)
- swivel-carabiner-1305tn-d × 1
- chicago-screw × 8

---

## Line: Leashes — Standard Leash

### Slug
standard-leash

### Line slug
leashes

### Name
Standard Leash

### Tagline
The everyday BioThane leash — pick your length: 2, 4, or 6 feet.

### Description
The everyday BioThane leash, made in the length you pick. Two feet for tight,
controlled heel work and urban sidewalks; four feet for relaxed walking with
room to reel in fast; six feet for loose-lead walking, recalls, and giving a
dog room to range while you stay connected. Finished with a Kanix-engraved
swivel carabiner and eight Chicago screws. Waterproof and odor-proof — it
doesn't soak up water, mud, or saliva, and wipes clean.

### Options
- Length (2 ft / 4 ft / 6 ft)
- BioThane color

### Parts
- biothane-strap (length × width)
- swivel-carabiner-1305tn-d × 1
- chicago-screw × 8

---

## Line: Leashes — Hands-Free Cross-Body Leash

### Slug
cross-body-leash

### Line slug
leashes

### Name
Hands-Free Cross-Body Leash

### Tagline
Wear it across your body, hands-free — pick your length: 6, 8, or 10 feet.

### Description
A long BioThane leash built to wear hands-free. A Kanix-engraved swivel
carabiner at each end and two double-ring hook points along the strap let you
clip back to form a loop — across your body, around your waist, or run two
dogs from one lead. Clip both ends to a single dog for an adjustable-length
walking leash, or open it up to its full length for recalls and range.
Waterproof and odor-proof — it doesn't soak up water, mud, or saliva, and
wipes clean.

### Options
- Length (6 ft / 8 ft / 10 ft)
- BioThane color

### Parts
- biothane-strap (length × width)
- swivel-carabiner-1305tn-d × 2
- double-ring × 2
- chicago-screw × 8

---

## Line: Heel Leads — Quick-Detach BioThane Heel Lead

### Slug
quick-detach-biothane-heel-lead

### Line slug
heel-leads

### Name
Quick-Detach BioThane Heel Lead

### Tagline
Hands-free, belt-mounted heel lead — both hands free for training and gear.

### Description
A hands-free belt-mounted heel lead, cut to a heel-position length: long
enough for the dog to walk at your hip, short enough that there's no slack
to manage. **Two parts joined by a cobra quick-release connector:** a **2 ft
leash** with a dual-action swivel carabiner (Kanix-engraved) at the collar
and the **cobra male** at its other end, and a **9" belt loop** that wraps
the belt and carries the **cobra female**. Snap the cobra together to mount;
pop it to detach — the belt loop stays on the belt. BioThane construction
wipes clean. The belt loop is also surfaced as a belt module in the Belt
System.

### Made to order
yes

### Options
- BioThane color
- Heel length (leash part)

### Parts

The cobra is one purchased buckle split across the two parts (male half on
the leash, female half on the belt loop), so it counts once. Total Chicago
screws: **14** (8 on the leash + 6 on the belt loop).

**Leash (2 ft)** — `scad/leash_jig_2ft_cobra_end.scad`:
- biothane-strap (24" finished × width)
- swivel-carabiner-1305tn-d × 1 — fold-back loop at the dog end (4 screws)
- cobra-buckle × 1 (male half) — fold-back loop at the belt end, 4" inset
  (4 screws)
- chicago-screw × 8

**Belt loop (9")** — `scad/leash_jig_belt_loop_9in.scad`:
- biothane-strap (9" finished × width)
- cobra-buckle (female half — same buckle as above, not a second one) —
  clamped between the 2.5"/4.5" pairs (2 screws)
- chicago-screw × 6 — the two end squares fold 180° and stack (4 screws form
  the belt loop) plus the 2 that capture the cobra female

### Notes
Shares the `quick-detach-biothane-heel-lead` entry in
[attachments.ts](site/src/data/attachments.ts) — the **belt loop** part loops
onto the belt, so it is both a Heel Leads line product and a belt module.
Keep the two in sync. The strap spec
([site/src/lib/strap/specs.ts](site/src/lib/strap/specs.ts)) models the
product as two variants, `leash` and `belt-loop`, mirroring the two SCAD
jigs.

---

## Line: Flat Collars — Bespoke Flat Collar

### Slug
flat-collar

### Line slug
flat-collars

### Name
Bespoke Flat Collar

### Tagline
A clean BioThane flat collar, made to your dog's measurements.

### Description
A bespoke flat collar cut from BioThane and built to your dog's neck size.
Quick-release buckle for fast on-and-off, with a couple inches of tighten
room built in so the fit stays right as your dog's coat or weight changes.
Waterproof, odor-proof, wipes clean.

### Made to order
yes

### Options
- BioThane color
- BioThane width (19 mm / ¾ in or 25 mm / 1 in)
- Neck circumference
- Buckle (zinc black / zinc silver / black official Cobra / black aluminum)

### Parts
- biothane-strap (neck circumference + adjustment × width)
- quick-release-buckle × 1
- chicago-screw × (TBD)

---

## Line: Martingale Collars — Bespoke Martingale Collar

### Slug
martingale-collar

### Line slug
martingale-collars

### Name
Bespoke Martingale Collar

### Tagline
Limited-slip control without the choke, built in BioThane.

### Description
A bespoke BioThane martingale collar — the limited-slip control loop
tightens just enough to prevent back-out without choking. Quick-release
buckle and a couple inches of tighten room, sized to your dog. The same
waterproof, wipe-clean BioThane as the rest of the line.

### Made to order
yes

### Options
- BioThane color
- BioThane width (19 mm / ¾ in or 25 mm / 1 in)
- Neck circumference
- Buckle (zinc black / zinc silver / black official Cobra / black aluminum)

### Parts
- biothane-strap (neck circumference + control loop + adjustment × width)
- quick-release-buckle × 1
- martingale-control-hardware × 1
- chicago-screw × (TBD)

---

## Line: E-Collar Straps — Bespoke E-Collar Strap

### Slug
ecollar-strap

### Line slug
ecollar-straps

### Name
Bespoke E-Collar Strap

### Tagline
A BioThane replacement strap sized to your receiver and your dog.

### Description
A bespoke BioThane strap for your e-collar receiver — a tougher,
wipe-clean alternative to the rubber strap your unit shipped with.
Quick-release buckle and a couple inches of tighten room, sized to your
dog's neck. (Bring your own receiver — this is the strap, not the unit.)

### Made to order
yes

### Options
- BioThane color
- BioThane width (19 mm / ¾ in or 25 mm / 1 in)
- Neck circumference
- Receiver model (hole spacing)
- Buckle (zinc black / zinc silver / black official Cobra / black aluminum)

### Parts
- biothane-strap (neck circumference + adjustment × width)
- quick-release-buckle × 1
- chicago-screw × (TBD, by receiver)
