#!/usr/bin/env node
/**
 * gen-straps.mjs — evaluate the parametric strap specs into `*.strap.json`
 * artifacts, one per product/variant, under `site/src/data/straps/`.
 *
 * This is the strap analog of `extract-holes.sh`: it runs the *equations*
 * (src/lib/strap/{model,specs}.ts) and writes the resulting geometry as
 * committed JSON sidecars the `StrapDiagram.astro` component reads. No
 * positions are hand-authored — everything is computed here.
 *
 * Imports the TypeScript model directly via Node's native type-stripping
 * (Node ≥ 22.12, which `package.json` engines requires).
 *
 * Per the repo's no-silent-skips rule, writes a proof artifact to
 * `test-logs/straps/run-summary.json` with `status` / `executed` /
 * `reason_if_zero`, and exits non-zero if zero artifacts were produced.
 */

import { mkdir, writeFile, rm, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildAllStraps } from "../src/lib/strap/specs.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SITE_DIR = join(__dirname, "..");
const OUT_DIR = join(SITE_DIR, "src", "data", "straps");
const PROOF_DIR = join(SITE_DIR, "test-logs", "straps");
const PROOF_FILE = join(PROOF_DIR, "run-summary.json");

async function writeProof(status, executed, reason) {
  await mkdir(PROOF_DIR, { recursive: true });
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
  const products = buildAllStraps();

  await mkdir(OUT_DIR, { recursive: true });

  // Clean stale artifacts so a removed product/variant can't linger.
  if (existsSync(OUT_DIR)) {
    for (const f of await readdir(OUT_DIR)) {
      if (f.endsWith(".strap.json")) await rm(join(OUT_DIR, f));
    }
  }

  let executed = 0;
  for (const product of products) {
    const artifact = {
      slug: product.slug,
      exampleSize: product.exampleSize,
      variants: product.renders,
    };
    const file = join(OUT_DIR, `${product.slug}.strap.json`);
    await writeFile(file, JSON.stringify(artifact, null, 2) + "\n");
    executed += 1;
    console.log(
      `strap: ${product.slug} → ${product.renders.length} variant(s) ` +
        `(${product.renders[0]?.counts.chicagoScrews ?? 0} screws)`,
    );
  }

  if (executed === 0) {
    await writeProof("fail", 0, "No strap specs produced any artifacts");
    console.error("FAIL: gen-straps executed 0 — no artifacts written");
    process.exit(1);
  }

  await writeProof("pass", executed, "");
  console.log(`Done. ${executed} strap artifact(s) in ${OUT_DIR}`);
}

main().catch(async (err) => {
  await writeProof("fail", 0, String(err?.message ?? err));
  console.error("FAIL: gen-straps threw:", err);
  process.exit(1);
});
