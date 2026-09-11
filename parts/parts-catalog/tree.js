// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// tree.js — resolution and cost roll-up for the Kanix parts tree.
//
// The catalog is stored FLAT (leaves in parts.js, assemblies in assemblies.js)
// and linked by id, which is how real BOM systems work: a node can be reused by
// many parents without being duplicated, and a price change lands in exactly
// one place. This module turns that flat store into the tree, and rolls cost up
// from the leaves.
//
//   resolve(id)        → the node, tagged "part" or "assembly"
//   costTree(id, opts) → a costed tree: every node carries its own rolled-up
//                        cost, so you can read the total at any depth
//   flatten(tree)      → the leaf totals, aggregated across the whole tree
//   validate()         → structural check: dangling refs, cycles, unpriced leaves
//
// ── Pricing ──────────────────────────────────────────────────────────────────
// Only leaves carry a price. `costTree` takes a `unitCost(partId, variant)`
// callback so the caller decides where prices come from — the public example
// prices, or the private real ones. The tree never knows which it got; it just
// multiplies and sums. That is what keeps real costs out of this repo.

import { parts, getPart, exampleUnitCostCents } from "./parts.js";
import { assemblies, getAssembly } from "./assemblies.js";

/** Resolve an id to a node, tagged with its kind. Returns null if unknown. */
export function resolve(id) {
  const part = getPart(id);
  if (part) return { kind: "part", node: part };
  const assembly = getAssembly(id);
  if (assembly) return { kind: "assembly", node: assembly };
  return null;
}

/** Every node id in the catalog, leaves and assemblies alike. */
export function allNodeIds() {
  return [...parts.map((p) => p.id), ...assemblies.map((a) => a.id)];
}

/** The costable roots: product and variant nodes, in declaration order. */
export function roots() {
  return assemblies.filter((a) => a.level === "product" || a.level === "variant");
}

/** All root nodes belonging to a product slug (one per costable variant). */
export function rootsForProduct(slug) {
  return roots().filter((a) => a.product === slug);
}

/**
 * Cost a node and everything beneath it.
 *
 * @param {string} id   Node id to cost.
 * @param {Object} [opts]
 * @param {(partId: string, variant?: string) => {cents: number, source: string}} [opts.unitCost]
 *        Price lookup for LEAVES. Defaults to the catalog's example prices.
 * @param {number} [opts.qty=1]   Quantity of this node within its parent.
 * @returns {Object} A costed tree node. `totalCents` is the cost of `qty` of
 *          this node; `unitCents` the cost of exactly one.
 */
export function costTree(id, opts = {}) {
  const {
    unitCost = (partId, variant) => ({
      cents: exampleUnitCostCents(partId, variant),
      source: "example",
    }),
    qty = 1,
    variant,
  } = opts;
  return costNode(id, qty, variant, unitCost, []);
}

function costNode(id, qty, variant, unitCost, ancestry) {
  if (ancestry.includes(id)) {
    throw new Error(
      `Cycle in parts tree: ${[...ancestry, id].join(" → ")}. A node cannot contain itself.`,
    );
  }

  const resolved = resolve(id);
  if (!resolved) {
    const parent = ancestry[ancestry.length - 1] ?? "(root)";
    throw new Error(`Unknown node id "${id}" referenced by "${parent}"`);
  }

  // A leaf: price it directly. This is the only place cents enter the tree.
  if (resolved.kind === "part") {
    const part = resolved.node;
    const { cents, source } = unitCost(id, variant);
    return {
      id,
      name: part.name,
      kind: "part",
      unit: part.unit,
      variant: variant ?? null,
      qty,
      unitCents: cents,
      totalCents: round(cents * qty),
      priceSource: source,
      supplier: part.supplier ?? null,
      children: [],
    };
  }

  // An assembly: cost the children, then sum. No price of its own, ever.
  const assembly = resolved.node;
  const nextAncestry = [...ancestry, id];
  const children = assembly.components.map((c) =>
    costNode(c.ref, c.qty, c.variant, unitCost, nextAncestry),
  );
  const unitCents = children.reduce((sum, c) => sum + c.totalCents, 0);

  return {
    id,
    name: assembly.name,
    kind: "assembly",
    level: assembly.level,
    unit: "each",
    variant: null,
    qty,
    unitCents,
    totalCents: round(unitCents * qty),
    // An assembly's price is derived, so it has no single source — report the
    // mix, so a partly-real analysis can't masquerade as fully real.
    priceSource: mergeSources(children),
    children,
  };
}

/**
 * Aggregate a costed tree down to its leaves: how much of each purchased part
 * a built unit actually consumes, across every branch. This is the shopping
 * list — what you'd hand a supplier.
 */
export function flatten(tree) {
  const totals = new Map();
  walk(tree, 1);
  return [...totals.values()].sort((a, b) => b.totalCents - a.totalCents);

  function walk(node, multiplier) {
    const effective = node.qty * multiplier;
    if (node.kind === "part") {
      const key = `${node.id}::${node.variant ?? ""}`;
      const existing = totals.get(key);
      if (existing) {
        existing.qty += effective;
        existing.totalCents = round(existing.unitCents * existing.qty);
      } else {
        totals.set(key, {
          id: node.id,
          name: node.name,
          variant: node.variant,
          unit: node.unit,
          qty: effective,
          unitCents: node.unitCents,
          totalCents: round(node.unitCents * effective),
          priceSource: node.priceSource,
        });
      }
      return;
    }
    for (const child of node.children) walk(child, effective);
  }
}

/**
 * Structural check over the whole catalog. Returns a list of problems — empty
 * means the tree is sound. Run this in the generator BEFORE costing, so a
 * broken tree fails loudly instead of silently costing zero.
 */
export function validate() {
  const problems = [];
  const known = new Set(allNodeIds());

  const seen = new Set();
  for (const id of allNodeIds()) {
    if (seen.has(id)) problems.push({ node: id, problem: "duplicate node id" });
    seen.add(id);
  }

  for (const assembly of assemblies) {
    if (!assembly.components?.length) {
      problems.push({ node: assembly.id, problem: "assembly has no components" });
      continue;
    }
    for (const c of assembly.components) {
      if (!known.has(c.ref)) {
        problems.push({ node: assembly.id, problem: `references unknown node "${c.ref}"` });
      }
      if (typeof c.qty !== "number" || Number.isNaN(c.qty)) {
        problems.push({ node: assembly.id, problem: `component "${c.ref}" has a non-numeric qty` });
      }
      if (c.qty < 0) {
        problems.push({ node: assembly.id, problem: `component "${c.ref}" has a negative qty` });
      }
    }
  }

  // Every leaf must be priceable, and every root must cost without cycling.
  for (const part of parts) {
    try {
      if (part.variants?.length) {
        for (const v of part.variants) exampleUnitCostCents(part.id, v.id);
      } else {
        exampleUnitCostCents(part.id);
      }
    } catch (err) {
      problems.push({ node: part.id, problem: err.message });
    }
  }
  for (const root of roots()) {
    try {
      costTree(root.id);
    } catch (err) {
      problems.push({ node: root.id, problem: err.message });
    }
  }

  return problems;
}

/** Cents are integers; quantities are not. Round once, at the boundary. */
function round(cents) {
  return Math.round(cents);
}

/** "example" if every descendant was example-priced, "real" if all real, else "mixed". */
function mergeSources(children) {
  const sources = new Set(children.map((c) => c.priceSource));
  if (sources.size === 1) return [...sources][0];
  return "mixed";
}
