#!/usr/bin/env node
/**
 * pre-pr.mjs — orchestrates the pre-PR gate with empty-artifact assertions.
 *
 * The legacy pre-pr was a chain of `&& ` between npm scripts. That chain
 * accepted exit code 0 as proof of success — even when the underlying
 * command did literally nothing (e.g. `bash scripts/run-e2e.sh` exiting 0
 * because services weren't up). This wrapper requires every step to
 * produce a proof artifact AND for that artifact to declare non-zero
 * work was done. A step that exits 0 but produces no proof FAILS.
 *
 * Each step has:
 *   - cmd:    the shell command to run
 *   - proof:  path (relative to repo root) to a file that must exist
 *             after the command succeeds
 *   - check:  optional function(proofContent) that returns true iff the
 *             proof shows non-vacuous work
 *
 * Output: writes test-logs/pre-pr/summary.json with one entry per step.
 * Exits 0 only if every step passed AND every proof check passed.
 */
import { execSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SITE_DIR = resolve(__dirname, "..");
const REPO_ROOT = resolve(SITE_DIR, "..");
const LOG_DIR = resolve(REPO_ROOT, "test-logs/pre-pr");
mkdirSync(LOG_DIR, { recursive: true });

const SUMMARY_PATH = resolve(LOG_DIR, "summary.json");

const steps = [
  {
    name: "typecheck",
    cmd: "npm run typecheck",
    proof: null, // tsc has no JSON artifact; exit code is enough but step must complete
  },
  {
    name: "test:unit",
    cmd: "npm run test:unit -- --reporter=json --outputFile=../test-logs/pre-pr/unit-results.json",
    proof: "test-logs/pre-pr/unit-results.json",
    check: (content) => {
      const data = JSON.parse(content);
      // vitest JSON: numTotalTests > 0 means tests were collected and run
      return (data.numTotalTests ?? 0) > 0;
    },
  },
  {
    name: "test:scad-round-trip",
    cmd: "npm run test:scad-round-trip",
    proof: null,
  },
  {
    name: "verify-holes",
    cmd: "bash scripts/verify-holes.sh",
    proof: null,
  },
  {
    name: "build",
    cmd: "npm run build",
    proof: "site/dist/index.html",
    check: () => {
      const stats = statSync(resolve(REPO_ROOT, "site/dist/index.html"));
      return stats.size > 100; // a real index.html, not an empty file
    },
  },
  {
    name: "test:e2e",
    cmd: "npm run test:e2e",
    proof: "test-logs/e2e/run-summary.json",
    check: (content) => {
      const data = JSON.parse(content);
      if (data.status !== "pass") return false;
      if ((data.executed ?? 0) === 0) return false;
      // Cross-check against expected spec count if available.
      const expectedPath = resolve(REPO_ROOT, "test-logs/e2e/expected-spec-count.txt");
      if (existsSync(expectedPath)) {
        const expected = Number.parseInt(
          readFileSync(expectedPath, "utf-8").trim(),
          10,
        );
        if (expected > 0 && data.executed < expected) {
          console.error(
            `pre-pr: e2e executed ${data.executed} tests but expected at least ${expected} spec files. Something is filtering tests.`,
          );
          return false;
        }
      }
      return true;
    },
  },
  {
    name: "test:a11y",
    cmd: "npm run test:a11y",
    proof: "test-logs/a11y/run-summary.json",
    check: (content) => {
      const data = JSON.parse(content);
      if (data.status !== "pass") return false;
      if ((data.executed ?? 0) === 0) return false;
      return true;
    },
  },
  {
    name: "size-check",
    cmd: "npm run size-check",
    proof: null,
  },
];

const results = [];
let overall = "pass";

for (const step of steps) {
  console.log(`\n── pre-pr: ${step.name} ────────────────────────────────`);
  const start = Date.now();
  let exitCode = 0;
  let stdoutTail = "";
  try {
    execSync(step.cmd, {
      cwd: SITE_DIR,
      stdio: "inherit",
      env: { ...process.env, CI: process.env.CI ?? "1" },
    });
  } catch (err) {
    exitCode = err.status ?? 1;
    stdoutTail = String(err.stderr ?? "").slice(-400);
  }
  const duration = Date.now() - start;

  let proofOk = true;
  let proofDetail = "";
  if (exitCode === 0 && step.proof) {
    const proofPath = resolve(REPO_ROOT, step.proof);
    if (!existsSync(proofPath)) {
      proofOk = false;
      proofDetail = `proof file missing: ${step.proof}`;
    } else if (step.check) {
      try {
        const content = readFileSync(proofPath, "utf-8");
        const ok = step.check(content);
        if (!ok) {
          proofOk = false;
          proofDetail = `proof file vacuous: ${step.proof} (check returned false)`;
        }
      } catch (e) {
        proofOk = false;
        proofDetail = `proof check threw: ${e.message}`;
      }
    }
  }

  const status =
    exitCode === 0 && proofOk
      ? "pass"
      : exitCode !== 0
        ? "fail"
        : "no-proof";
  if (status !== "pass") overall = "fail";

  results.push({
    name: step.name,
    cmd: step.cmd,
    exit_code: exitCode,
    duration_ms: duration,
    proof_path: step.proof,
    proof_ok: proofOk,
    proof_detail: proofDetail,
    status,
    stdout_tail: stdoutTail,
  });

  if (status === "fail") {
    console.error(`\n✗ pre-pr step "${step.name}" FAILED (exit ${exitCode}). Stopping.`);
    break;
  }
  if (status === "no-proof") {
    console.error(
      `\n✗ pre-pr step "${step.name}" exited 0 but produced no valid proof: ${proofDetail}`,
    );
    console.error("  This is a silent-skip failure. Fix the step or its proof emission.");
    break;
  }
  console.log(`✓ ${step.name} (${duration}ms)`);
}

writeFileSync(
  SUMMARY_PATH,
  JSON.stringify(
    {
      overall,
      timestamp: new Date().toISOString(),
      steps: results,
    },
    null,
    2,
  ),
  "utf-8",
);

console.log(`\n── pre-pr: ${overall.toUpperCase()} ─────────────────────────`);
console.log(`Summary written to ${SUMMARY_PATH}`);
process.exit(overall === "pass" ? 0 : 1);
