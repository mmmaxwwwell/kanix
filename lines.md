# Kanix Product Lines — Source (the organizing spine)

This file is the **authoring source** for the six top-level product lines
that organize the whole site. The data file the site reads is
[site/src/data/lines.ts](site/src/data/lines.ts).

**Workflow:** edit this markdown, then regenerate `lines.ts` from it. Lines
are the *primary* IA — the homepage leads with them, nav points to them,
and every product belongs to exactly one line.

Each line just has the qualities it has — there is no family or classification
field. The relevant qualities:

- The **Belt System** is the 3D-printed, open-source line: downloadable STLs
  under CC-BY-NC-ND ("print it yourself"). Authored in
  [loadouts.md](loadouts.md) + [attachments.ts](site/src/data/attachments.ts).
  It links out to its existing modules / loadouts / belt-editor surfaces.
- The other five lines are **BioThane** physical goods Kanix makes and sells
  (**no open-source framing**). Authored in
  [collars-leashes.md](collars-leashes.md).
  - **Leashes** and **Heel Leads** ship in **stock lengths** — you pick a
    length, not a measurement.
  - **Flat Collars**, **Martingale Collars**, and **E-Collar Straps** are
    **made to measure** (built from the customer's measurements).

---

## Line: Belt System

### Slug
belt-system

### Tagline
Modular, 3D-printable belt mounts for dog handlers.

### Description
The open-source modular belt system: 3D-printed plates and modules that
bolt onto a duty belt or belt-clip adapter. Browse modules, start from a
suggested loadout, or design your own in the belt editor.

### Surfaces
- /lines/belt-system/#modules (modules)
- /lines/belt-system/#loadouts (loadouts)
- /belt-editor/ (interactive editor)

---

## Line: Leashes

### Slug
leashes

### Tagline
BioThane leashes and heel leads with a Kanix-engraved swivel carabiner.

### Description
BioThane leashes and heel leads finished with a Kanix-engraved swivel
carabiner and eight Chicago screws — a short Traffic Handle, a Standard Leash
in your choice of 2/4/6 foot length, a hands-free Cross-Body Leash (6/8/10
ft), and a hands-free belt-mounted heel lead.

### Products
- traffic-handle
- standard-leash
- cross-body-leash
- quick-detach-biothane-heel-lead

---

## Line: Collars

### Slug
collars

### Tagline
Made-to-measure BioThane collars and e-collar straps.

### Description
Made-to-measure BioThane neckwear sized to your dog — a flat collar, a
limited-slip martingale, and a replacement strap for your e-collar receiver.
Each ships with a quick-release buckle and a couple inches of tighten room.

### Products
- flat-collar
- martingale-collar
- ecollar-strap
