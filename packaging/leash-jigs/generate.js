#!/usr/bin/env node
/**
 * leash-jigs/generate.js — the BioThane fabrication-output generator.
 *
 * Reads the parametric strap specs (the same `site/src/lib/strap/` model the
 * website's schematic uses) and, per product/variant, emits the *shop
 * artifacts* needed to build that exact unit repeatably:
 *
 *   1. `output/jigs/<product>-<variant>-<end>.scad` + `.stl` — printable
 *      hole-punch jig(s). Each jig composes the shared 4-hole-square primitive
 *      in `scad/lib/leash-jig.scad`, so the SCAD geometry and the strap model
 *      stay in sync by construction (one source of truth for the square).
 *   2. `output/instructions/<product>-<variant>.md` — a build sheet: cut
 *      length, which jig(s) to print, the punch sequence, the fold/screw steps,
 *      and the hardware list.
 *
 * This mirrors the `packaging/<asset>/` generators (input → `npm run generate`
 * → `output/`). Per the repo's no-silent-skips rule it writes a proof artifact
 * to `output/run-summary.json` with `status` / `executed` / `reason_if_zero`
 * and exits non-zero if zero units were produced.
 */

import { mkdir, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

import { productStrapSpecs } from "../../site/src/lib/strap/specs.ts";
import { buildStrap } from "../../site/src/lib/strap/model.ts";
import { buildInstructions, jigsForSpec } from "../../site/src/lib/strap/instructions.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const SCAD_DIR = join(REPO_ROOT, "scad");
const OUT_DIR = join(__dirname, "output");
const JIGS_DIR = join(OUT_DIR, "jigs");
const DOCS_DIR = join(OUT_DIR, "instructions");
const PROOF_FILE = join(OUT_DIR, "run-summary.json");

const LICENSE = [
  "// Copyright (c) 2026 mmmaxwwwell",
  "// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/",
].join("\n");

/** SCAD source for one jig: end square + (for two-square jigs) a second square. */
function jigScad(jig) {
  const lines = [LICENSE, "//"];
  if (jig.kind === "buckle") {
    lines.push(
      "// Single 4-hole square jig — fastens the strap around a buckle bar.",
      "include <lib/leash-jig.scad>",
      "$fn = 64;",
      "jig_len = edge_to_center + hole_pitch + edge_to_center;",
      "leash_jig(length = jig_len, hole_ys = end_square_rows());",
    );
  } else {
    lines.push(
      `// Two 4-hole squares: one flush with the strap end + a second ${jig.insetIn}" in`,
      "// (folded square-onto-square at the midpoint).",
      "include <lib/leash-jig.scad>",
      "$fn = 64;",
      `inner_edge = ${jig.insetIn} * inch;`,
      "jig_len = inner_edge + edge_to_center + hole_pitch + edge_to_center;",
      "leash_jig(length = jig_len,",
      "          hole_ys = concat(end_square_rows(), inset_square_rows(inner_edge)));",
    );
  }
  return lines.join("\n") + "\n";
}

/** Render the shared {@link buildInstructions} output as a build-sheet markdown. */
function instructionsMd(spec, instr) {
  const L = [];
  L.push(`# ${spec.slug} — ${spec.variant} build sheet`);
  L.push("");
  L.push(instr.measurement);
  L.push("");
  L.push("## Jigs to print");
  for (const j of instr.jigs) {
    L.push(`- **${j.label}** — ${j.kind === "buckle" ? "one 4-hole square" : `two 4-hole squares ${(j.insetIn * 2.54).toFixed(1)} cm apart`}.`);
  }
  L.push("");
  L.push("## Hole positions");
  L.push(
    `${instr.holeMap.rows.length} rows · ${instr.holeMap.holeDiameterMm} mm holes · ` +
      `${instr.holeMap.squareRowPitchMm.toFixed(1)} mm between the two rows of each square. ` +
      `Distances from the near (handle / origin) end.`,
  );
  L.push("");
  L.push("| Row | From end (mm) | Lateral pitch (mm) |");
  L.push("|----:|--------------:|-------------------:|");
  instr.holeMap.rows.forEach((r, i) =>
    L.push(`| ${i + 1} | ${r.fromEndMm.toFixed(1)} | ${r.lateralPitchMm.toFixed(1)} |`),
  );
  L.push("");
  L.push("## Steps");
  instr.steps.forEach((s, i) => L.push(`${i + 1}. **${s.title}** — ${s.detail}`));
  L.push("");
  L.push("## Hardware");
  for (const h of instr.hardware) L.push(`- ${h}`);
  L.push("");
  return L.join("\n");
}

async function writeProof(status, executed, reason) {
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(
    PROOF_FILE,
    JSON.stringify({ status, executed, passed: executed, failed: 0, reason_if_zero: reason }, null, 2) + "\n",
  );
}

async function main() {
  // Clean previous run.
  if (existsSync(OUT_DIR)) await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(JIGS_DIR, { recursive: true });
  await mkdir(DOCS_DIR, { recursive: true });

  // De-dup identical jigs (many products share the carabiner-3in / handle-12in
  // jig) so we render each unique jig once.
  const renderedJigs = new Set();
  let units = 0;

  for (const product of productStrapSpecs) {
    for (const spec of product.variants) {
      const render = buildStrap(spec);
      const jigs = jigsForSpec(spec);

      for (const j of jigs) {
        const key = `${j.kind}-${j.insetIn}`;
        if (renderedJigs.has(key)) continue;
        renderedJigs.add(key);

        const base = `${j.kind}-${String(j.insetIn).replace(".", "p")}in`;
        const scadPath = join(JIGS_DIR, `${base}.scad`);
        const stlPath = join(JIGS_DIR, `${base}.stl`);
        await writeFile(scadPath, jigScad(j));
        // Render via OpenSCAD. The jig includes <lib/leash-jig.scad>; OpenSCAD
        // resolves library includes via OPENSCADPATH, so point it at scad/.
        execFileSync("openscad", ["-o", stlPath, scadPath], {
          stdio: "pipe",
          env: { ...process.env, OPENSCADPATH: SCAD_DIR },
        });
      }

      const instr = buildInstructions(spec, render);
      const mdPath = join(DOCS_DIR, `${spec.slug}-${spec.variant}.md`);
      await writeFile(mdPath, instructionsMd(spec, instr));
      units += 1;
      console.log(`jig+doc: ${spec.slug} ${spec.variant} (${jigs.length} jig(s), ${render.counts.chicagoScrews} screws)`);
    }
  }

  if (units === 0) {
    await writeProof("fail", 0, "No strap specs produced any build units");
    console.error("FAIL: leash-jigs executed 0 — no units written");
    process.exit(1);
  }
  await writeProof("pass", units, "");
  console.log(`Done. ${units} build unit(s), ${renderedJigs.size} unique jig(s) in ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
