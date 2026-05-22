#!/usr/bin/env node
// parse-csg.mjs — Parse OpenSCAD echo output for KANIX_ANCHOR lines.
//
// Reads OpenSCAD stderr/stdout from stdin (or a file path argument).
// Extracts lines matching: ECHO: "KANIX_ANCHOR|<name>|<x>|<y>|<z>|<nx>|<ny>|<nz>"
// Emits IC-001 compliant JSON to stdout:
//   { "model": "<filename>", "anchors": [ { name, x, y, z, normal, boltSize } ] }
//
// Usage:
//   openscad -o /dev/null model.scad 2>&1 | node parse-csg.mjs <model-filename>
//   node parse-csg.mjs <model-filename> < openscad-output.txt

import { createInterface } from "node:readline";

const modelName = process.argv[2];
if (!modelName) {
  process.stderr.write("Usage: parse-csg.mjs <model-filename>\n");
  process.exit(1);
}

const anchors = [];
const rl = createInterface({ input: process.stdin });

const ANCHOR_RE = /ECHO:\s*"KANIX_ANCHOR\|([^|]+)\|([-\d.e+]+)\|([-\d.e+]+)\|([-\d.e+]+)\|([-\d.e+]+)\|([-\d.e+]+)\|([-\d.e+]+)(?:\|([^"]*))?"/ ;

for await (const line of rl) {
  const m = line.match(ANCHOR_RE);
  if (!m) continue;

  const [, name, xs, ys, zs, nxs, nys, nzs, boltRaw] = m;
  anchors.push({
    name,
    x: parseFloat(xs),
    y: parseFloat(ys),
    z: parseFloat(zs),
    normal: [parseFloat(nxs), parseFloat(nys), parseFloat(nzs)],
    boltSize: boltRaw || "M5",
  });
}

const result = { model: modelName, anchors };
process.stdout.write(JSON.stringify(result, null, 2) + "\n");

if (anchors.length === 0) {
  process.stderr.write(`WARN: no anchors found for ${modelName}\n`);
  process.exit(1);
}
