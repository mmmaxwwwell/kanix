// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// config.js — one place for configuration, validated on startup.
//
// Fails fast and loudly: a sourcing run that starts, spends API calls, reads a
// stack of invoices, and only then discovers it has nowhere to write has
// wasted both money and the operator's attention.

import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Claude Opus 5 — this is judgment work on messy documents, not a lookup. */
export const MODEL = "claude-opus-5";

/** Extractions are bounded; this is headroom, not a target. */
export const MAX_TOKENS = 16000;

/**
 * `high` is the floor for intelligence-sensitive work, and misreading a
 * decimal place on an invoice is exactly the failure this is guarding against.
 */
export const EFFORT = "high";

/** Rows at or below this confidence are held back for human review. */
export const REVIEW_CONFIDENCE = new Set(["low"]);

export function loadConfig(overrides = {}) {
  const privateCostsDir =
    overrides.privateCostsDir ??
    process.env.KANIX_PRIVATE_COSTS_DIR ??
    resolve(__dirname, "..", "parts-costs-private");

  const config = {
    model: overrides.model ?? process.env.KANIX_AI_MODEL ?? MODEL,
    effort: overrides.effort ?? process.env.KANIX_AI_EFFORT ?? EFFORT,
    maxTokens: MAX_TOKENS,
    // Server-side fallbacks re-serve a request that safety classifiers decline,
    // rather than failing the run. Off-switch exists because it is a beta
    // parameter and a beta parameter can start rejecting combinations.
    useFallbacks: (process.env.KANIX_AI_FALLBACKS ?? "1") !== "0",
    privateCostsDir,
    // Writing is opt-in. The default is to print what WOULD be written, because
    // the destination is a cost catalog and an unreviewed AI extraction has no
    // business landing in one unasked.
    dryRun: overrides.dryRun ?? true,
  };

  const problems = [];
  const validEfforts = ["low", "medium", "high", "xhigh", "max"];
  if (!validEfforts.includes(config.effort)) {
    problems.push(
      `KANIX_AI_EFFORT is "${config.effort}"; expected one of ${validEfforts.join(", ")}`,
    );
  }
  if (!config.dryRun && !existsSync(config.privateCostsDir)) {
    problems.push(
      `Private costs package not found at ${config.privateCostsDir}. ` +
        "Real costs must never be written into this public repo — create the " +
        "private package first (see ../cost-analysis/PRIVATE-COSTS.md), or " +
        "re-run without --write to preview.",
    );
  }
  if (problems.length > 0) {
    throw new ConfigError(problems);
  }
  return config;
}

export class ConfigError extends Error {
  constructor(problems) {
    super(`Configuration is invalid:\n  - ${problems.join("\n  - ")}`);
    this.name = "ConfigError";
    this.problems = problems;
    this.exitCode = 78; // EX_CONFIG
  }
}
