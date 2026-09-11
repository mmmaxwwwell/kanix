#!/usr/bin/env node
// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// cost-analysis/generate.js — the Kanix material-cost generator.
//
// Consumes the PUBLIC parts catalog (`parts/parts-catalog/`) — a TREE of priced
// leaves and the assemblies built from them — and, when present, a SEPARATE
// PRIVATE costs package holding our real per-part costs, suppliers, MOQ, and
// lead times. It rolls cost up the tree from the leaves and emits:
//
//   output/cost-analysis.json   — machine-readable, the full costed tree.
//   output/cost-report.md       — a readable breakdown, indented by depth.
//   output/run-summary.json     — the repo's proof artifact (status/executed).
//
// ── Example vs. real (the secrecy switch) ────────────────────────────────────
// By default the generator runs in EXAMPLE mode: it prices leaves from the
// public catalog's `exampleCostCents`, so output is safe to publish and the
// public calculator can use it. If the private costs package resolves, it runs
// in REAL mode and overrides each leaf's unit cost. REAL-mode output goes to
// the same (git-ignored) place — never commit real numbers. Assemblies have no
// price of their own in either mode; they are always Σ(qty × child cost).
//
// ── Resolving the private costs package ──────────────────────────────────────
// Priority order (first that resolves wins):
//   1. The installed `kanix-parts-costs-private` npm package — an OPTIONAL
//      dependency (see package.json) that `npm install` pulls from the private
//      git repo. Optional so a public install (no repo access) still succeeds
//      and simply runs in EXAMPLE mode.
//   2. $KANIX_PRIVATE_COSTS — absolute path to the private package entry.
//   3. A sibling `../parts-costs-private/index.js`.
//   4. None → EXAMPLE mode.
// See ./PRIVATE-COSTS.md for the exact contract.

import { mkdir, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  roots,
  costTree,
  flatten,
  validate,
  exampleUnitCostCents,
} from "kanix-parts-catalog";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "output");
const JSON_OUT = join(OUT_DIR, "cost-analysis.json");
const MD_OUT = join(OUT_DIR, "cost-report.md");
const PROOF_FILE = join(OUT_DIR, "run-summary.json");

const CATALOG_DIR = resolvePath(__dirname, "..", "parts-catalog");

function normalizePrivate(mod, source) {
  const realCosts = mod.realCosts ?? mod.default?.realCosts ?? mod.default ?? {};
  const partMeta = mod.partMeta ?? mod.default?.partMeta ?? {};
  return { source, realCosts, partMeta };
}

async function loadPrivateCosts() {
  // 1. The optional-dependency npm package (installed from the private repo).
  try {
    const mod = await import("kanix-parts-costs-private");
    return normalizePrivate(mod, "kanix-parts-costs-private (installed package)");
  } catch (err) {
    // ERR_MODULE_NOT_FOUND is the normal "not installed" case → EXAMPLE mode.
    if (err?.code !== "ERR_MODULE_NOT_FOUND" && err?.code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") {
      console.warn(`WARN: kanix-parts-costs-private present but failed to load: ${err.message}`);
    }
  }

  // 2–3. Local-checkout escape hatches (env var, then sibling directory).
  const candidates = [
    process.env.KANIX_PRIVATE_COSTS,
    resolvePath(CATALOG_DIR, "..", "parts-costs-private", "index.js"),
  ].filter(Boolean);

  for (const candidate of candidates) {
    const abs = resolvePath(candidate);
    if (!existsSync(abs)) continue;
    try {
      const mod = await import(pathToFileURL(abs).href);
      return normalizePrivate(mod, abs);
    } catch (err) {
      console.warn(`WARN: failed to load private costs at ${abs}: ${err.message}`);
    }
  }
  return null;
}

/**
 * Build the leaf price lookup the tree calls for every leaf it costs. REAL when
 * the private package has priced that part, EXAMPLE otherwise — so a partially
 * sourced catalog degrades per-part instead of all-or-nothing.
 */
function makeUnitCost(privateCosts) {
  return (partId, variant) => {
    if (privateCosts) {
      const real = privateCosts.realCosts[partId];
      if (real != null) {
        const cents = variant && typeof real === "object" ? real[variant] : real;
        if (typeof cents === "number") return { cents, source: "real" };
      }
    }
    return { cents: exampleUnitCostCents(partId, variant), source: "example" };
  };
}

const dollars = (cents) => `$${(cents / 100).toFixed(2)}`;

/** Render one costed tree as indented Markdown rows, deepest detail included. */
function treeRows(node, depth, lines) {
  const indent = "  ".repeat(depth);
  const variantTag = node.variant ? ` (${node.variant})` : "";
  const qty = Number.isInteger(node.qty) ? node.qty : node.qty.toFixed(2);
  const kindTag = node.kind === "assembly" ? " *(assembly)*" : "";
  lines.push(
    `| ${indent}${node.name}${variantTag}${kindTag} | ${qty} | ${node.unit} | ` +
      `${dollars(node.unitCents)} | ${dollars(node.totalCents)} | ${node.priceSource} |`,
  );
  for (const child of node.children) treeRows(child, depth + 1, lines);
}

/**
 * How much of this run is actually real: distinct purchased parts priced from
 * the private package, over distinct purchased parts priced at all.
 */
function leafCoverage(analyses) {
  const real = new Set();
  const all = new Set();
  for (const a of analyses) {
    for (const leaf of a.purchasedParts) {
      const key = `${leaf.id}::${leaf.variant ?? ""}`;
      all.add(key);
      if (leaf.priceSource === "real") real.add(key);
    }
  }
  return { realParts: real.size, totalParts: all.size };
}

function reportMd(analyses, mode, privateSource, coverage) {
  const L = [];
  L.push("# Kanix material cost analysis");
  L.push("");
  L.push(`**Mode:** ${mode === "real" ? "REAL (private costs)" : "EXAMPLE (placeholder prices)"}`);
  if (mode === "real") {
    L.push("");
    L.push(
      `**Coverage:** ${coverage.realParts} of ${coverage.totalParts} distinct ` +
        "purchased parts are priced from real costs; the rest fall back to " +
        "example prices. Rows are tagged individually in the Source column.",
    );
    L.push("");
    if (coverage.realParts === 0) {
      L.push(
        "> ⚠️ A private costs package resolved but priced nothing — every " +
          "figure below is still an example price. Populate it with " +
          "`parts/sourcing-ai` before treating these as real.",
      );
    } else {
      L.push("> ⚠️ This report contains real Kanix costs. It is git-ignored — do not commit or publish.");
    }
    L.push(`> Private costs source: \`${privateSource}\``);
  } else {
    L.push("");
    L.push("> Example prices only — safe to publish. Real costs live in the private package.");
  }
  L.push("");
  L.push(
    "Every row is a node in the parts tree. Assemblies carry no price of their " +
      "own — their cost is the sum of the rows nested beneath them.",
  );
  L.push("");

  for (const a of analyses) {
    L.push(`## ${a.name}`);
    L.push(`*Line: ${a.line} · Product: \`${a.product}\` · Total: **${dollars(a.totalCents)}***`);
    L.push("");
    L.push("| Node | Qty | Unit | Unit cost | Extended | Source |");
    L.push("|------|----:|------|----------:|---------:|--------|");
    const rows = [];
    for (const child of a.tree.children) treeRows(child, 0, rows);
    L.push(...rows);
    L.push(`| **Total** | | | | **${dollars(a.totalCents)}** | ${a.tree.priceSource} |`);
    L.push("");
    L.push("<details><summary>Purchased parts (tree flattened to the shopping list)</summary>");
    L.push("");
    L.push("| Part | Qty | Unit | Unit cost | Extended |");
    L.push("|------|----:|------|----------:|---------:|");
    for (const l of a.purchasedParts) {
      const variantTag = l.variant ? ` (${l.variant})` : "";
      const qty = Number.isInteger(l.qty) ? l.qty : l.qty.toFixed(2);
      L.push(
        `| ${l.name}${variantTag} | ${qty} | ${l.unit} | ${dollars(l.unitCents)} | ${dollars(l.totalCents)} |`,
      );
    }
    L.push("");
    L.push("</details>");
    L.push("");
  }
  return L.join("\n") + "\n";
}

async function writeProof(status, executed, reason) {
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(
    PROOF_FILE,
    JSON.stringify(
      { status, executed, passed: executed, failed: 0, reason_if_zero: reason },
      null,
      2,
    ) + "\n",
  );
}

async function main() {
  if (existsSync(OUT_DIR)) await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });

  // Validate the TREE before costing anything. A dangling ref or a cycle must
  // fail loudly — a silently-zero branch would understate cost, which is
  // exactly the silent-skip failure this repo refuses to tolerate.
  const problems = validate();
  if (problems.length > 0) {
    const detail = problems.map((p) => `${p.node}: ${p.problem}`).join("; ");
    await writeProof("fail", 0, `Parts tree is structurally invalid — ${detail}`);
    console.error("FAIL: parts tree is structurally invalid");
    for (const p of problems) console.error(`  ${p.node}: ${p.problem}`);
    process.exit(1);
  }

  const privateCosts = await loadPrivateCosts();
  const mode = privateCosts ? "real" : "example";
  if (privateCosts) {
    console.log(`REAL mode — using private costs from ${privateCosts.source}`);
  } else {
    console.log("EXAMPLE mode — no private costs package found (using example prices)");
  }
  const unitCost = makeUnitCost(privateCosts);

  const analyses = roots().map((root) => {
    const tree = costTree(root.id, { unitCost });
    return {
      id: root.id,
      product: root.product,
      line: root.line,
      level: root.level,
      name: root.name,
      totalCents: tree.totalCents,
      priceSource: tree.priceSource,
      tree,
      purchasedParts: flatten(tree),
    };
  });

  // "REAL mode" only means a private package resolved — it does not mean the
  // numbers are real. A package that prices two parts out of twenty produces a
  // report that is 90% example, and a header claiming otherwise would be the
  // same silent lie this repo refuses elsewhere. Report actual coverage.
  const coverage = leafCoverage(analyses);

  if (analyses.length === 0) {
    await writeProof("fail", 0, "No costable roots — the parts tree produced 0 analyses");
    console.error("FAIL: cost-analysis executed 0 — no costable roots in the tree");
    process.exit(1);
  }

  await writeFile(
    JSON_OUT,
    JSON.stringify(
      {
        mode,
        coverage,
        privateSource: privateCosts?.source ?? null,
        generatedFrom: "kanix-parts-catalog",
        currency: "USD-cents",
        analyses,
      },
      null,
      2,
    ) + "\n",
  );
  await writeFile(MD_OUT, reportMd(analyses, mode, privateCosts?.source, coverage));
  await writeProof("pass", analyses.length, "");

  for (const a of analyses) {
    console.log(`cost: ${a.id} = ${dollars(a.totalCents)} (${a.priceSource})`);
  }
  console.log(
    `Done. ${analyses.length} cost analysis(es) in ${OUT_DIR} [${mode} mode] — ` +
      `${coverage.realParts}/${coverage.totalParts} distinct parts priced from real costs.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
