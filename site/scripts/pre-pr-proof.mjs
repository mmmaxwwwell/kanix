#!/usr/bin/env node
/**
 * pre-pr-proof.mjs — prints the proof summary in human-readable form.
 *
 * Required to be pasted into the PR description per CLAUDE.md. The
 * verifier checks that the printed counts match the artifacts on disk.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "../..");

const SUMMARY = resolve(REPO_ROOT, "test-logs/pre-pr/summary.json");
if (!existsSync(SUMMARY)) {
  console.error(`No pre-pr summary at ${SUMMARY}. Run 'npm run pre-pr' first.`);
  process.exit(1);
}
const data = JSON.parse(readFileSync(SUMMARY, "utf-8"));

console.log(`## Pre-PR proof — ${data.overall.toUpperCase()}`);
console.log(`Timestamp: ${data.timestamp}`);
console.log("");
console.log("| Step | Status | Exit | Duration | Proof |");
console.log("|------|--------|------|----------|-------|");
for (const s of data.steps) {
  const proof = s.proof_path ?? "(none)";
  const proofMark = s.proof_path
    ? s.proof_ok
      ? "✓"
      : `✗ ${s.proof_detail}`
    : "—";
  console.log(
    `| ${s.name} | ${s.status} | ${s.exit_code} | ${s.duration_ms}ms | ${proofMark} (${proof}) |`,
  );
}
console.log("");

// E2E details
const e2eSummary = resolve(REPO_ROOT, "test-logs/e2e/run-summary.json");
if (existsSync(e2eSummary)) {
  const e2e = JSON.parse(readFileSync(e2eSummary, "utf-8"));
  console.log("### E2E");
  console.log(
    `- status: ${e2e.status}, executed: ${e2e.executed}, passed: ${e2e.passed}, failed: ${e2e.failed}, skipped: ${e2e.skipped}`,
  );
  if (e2e.status !== "pass") {
    console.log(`- reason: ${e2e.reason_if_zero}`);
  }
  const expectedPath = resolve(REPO_ROOT, "test-logs/e2e/expected-spec-count.txt");
  if (existsSync(expectedPath)) {
    const expected = Number.parseInt(
      readFileSync(expectedPath, "utf-8").trim(),
      10,
    );
    console.log(`- expected spec files: ${expected}`);
  }
}

process.exit(data.overall === "pass" ? 0 : 1);
