// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// record.js — assemble a sourcing record and write it to the PRIVATE package.
//
// This module is the boundary where real money stops being an extraction
// result and becomes a stored cost. Two rules hold it:
//
//   1. Nothing real is ever written into this repo. The destination is the
//      private costs package, resolved from config and checked to exist.
//   2. Nothing unreviewed is written at all. Low-confidence and unmatched rows
//      are separated out and held; they are reported, never stored.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { computeLandedCosts } from "./landed.js";
import { REVIEW_CONFIDENCE } from "./config.js";

/**
 * Turn an extraction plus its part matches into a sourcing record: accepted
 * rows with landed unit costs, and held rows with the reason each was held.
 *
 * @param {Object} args
 * @param {Object} args.extraction   Raw output from an extract* function.
 * @param {Map}    args.matches      description → match, from matchDescriptions.
 * @param {string} args.kind         "purchase-record" | "listing" | "note"
 * @param {string} args.sourceRef    Path or URL the data came from.
 * @param {"value"|"quantity"} [args.basis]
 */
export function buildRecord({ extraction, matches, kind, sourceRef, basis = "value" }) {
  const accepted = [];
  const held = [];

  for (const line of extraction.lines ?? []) {
    const match = matches.get(line.description);
    if (!match?.partId) {
      held.push({
        ...line,
        reason: match?.reasoning
          ? `No catalog part matched. ${match.reasoning}`
          : "No catalog part matched.",
      });
      continue;
    }
    // Confidence is the weaker of the two judgements: reading the line and
    // identifying the part are both places this can go wrong, and a record is
    // only as trustworthy as its weakest step.
    if (REVIEW_CONFIDENCE.has(line.confidence) || REVIEW_CONFIDENCE.has(match.confidence)) {
      held.push({
        ...line,
        partId: match.partId,
        reason:
          `Held for review — extraction confidence ${line.confidence}, ` +
          `match confidence ${match.confidence}.`,
      });
      continue;
    }
    accepted.push({
      partId: match.partId,
      variant: match.variant ?? undefined,
      qty: line.quantity,
      unitPriceCents: line.unitPriceCents,
      description: line.description,
      matchedVia: match.via,
    });
  }

  // Landed costs only mean something when real freight was paid, so only a
  // purchase record gets them. A listing price is an asking price and a note is
  // a recollection; presenting either as a landed cost would be a lie of
  // formatting.
  let costed = null;
  if (accepted.length > 0 && kind === "purchase-record") {
    costed = computeLandedCosts({
      lines: accepted,
      shippingCents: extraction.shippingCents ?? 0,
      taxCents: extraction.taxCents ?? 0,
      otherFeesCents: extraction.otherFeesCents ?? 0,
      discountCents: extraction.discountCents ?? 0,
      basis,
    });
  }

  // Reconcile against the printed total. A mismatch usually means a missed line
  // or a misread figure; surfacing it is the cheapest audit available.
  let reconciliation = null;
  if (kind === "purchase-record" && extraction.documentTotalCents > 0 && costed) {
    const deltaCents = costed.totalCents - extraction.documentTotalCents;
    reconciliation = {
      documentTotalCents: extraction.documentTotalCents,
      computedTotalCents: costed.totalCents,
      deltaCents,
      // Held rows legitimately explain a shortfall, so only flag when
      // everything was accepted and it still does not add up.
      balanced: deltaCents === 0,
      note:
        deltaCents === 0
          ? "Extracted lines reconcile to the printed total."
          : held.length > 0
            ? `Off by ${deltaCents} cents, but ${held.length} line(s) were held — likely accounts for it.`
            : `Off by ${deltaCents} cents with no held lines. Re-check the document.`,
    };
  }

  return {
    kind,
    sourceRef,
    supplier: extraction.supplier ?? null,
    orderReference: extraction.orderReference || null,
    orderDate: extraction.orderDate || null,
    currency: extraction.currency ?? null,
    accepted: costed?.lines ?? accepted,
    held,
    totals: costed
      ? {
          subtotalCents: costed.subtotalCents,
          overheadCents: costed.overheadCents,
          totalCents: costed.totalCents,
          basis: costed.basis,
        }
      : null,
    reconciliation,
    moq: extraction.moq || null,
    leadTimeDays: extraction.leadTimeDays || null,
    orderNote: extraction.orderNote || null,
    unstated: extraction.unstated ?? [],
  };
}

/**
 * Append the record to the private package's sourcing log and refresh the
 * derived `realCosts` map that the cost-analysis generator consumes.
 *
 * The log is append-only and the source of truth: it keeps every observation
 * with its provenance, so a cost can always be traced back to the document it
 * came from. `realCosts` is regenerated from it — a derived artifact, never
 * hand-edited, exactly like the cost analyses themselves.
 */
export async function writeRecord(record, config) {
  const dir = config.privateCostsDir;
  if (!existsSync(dir)) {
    throw new Error(
      `Private costs package not found at ${dir}. Real costs must never be ` +
        "written into the public repo.",
    );
  }

  const logDir = join(dir, "sourcing");
  await mkdir(logDir, { recursive: true });

  const logPath = join(logDir, "observations.json");
  const log = existsSync(logPath)
    ? JSON.parse(await readFile(logPath, "utf8"))
    : { observations: [] };

  log.observations.push({
    // Timestamped at write time so the log reads as a chronology of what we
    // learned, and a later observation can supersede an earlier one.
    observedAt: new Date().toISOString(),
    ...record,
  });
  await writeFile(logPath, JSON.stringify(log, null, 2) + "\n");

  const realCosts = deriveRealCosts(log.observations);
  await writeFile(
    join(dir, "real-costs.generated.json"),
    JSON.stringify(realCosts, null, 2) + "\n",
  );

  return { logPath, partsUpdated: Object.keys(realCosts).length };
}

/**
 * Collapse the observation log into the `realCosts` shape the generator wants.
 *
 * Most recent landed observation wins per part: prices move, and the newest
 * real purchase is the best estimate of what the next one costs. Listings and
 * notes are recorded in the log but do not set a real cost — only money we
 * actually spent does.
 */
export function deriveRealCosts(observations) {
  const realCosts = {};
  const ordered = [...observations].sort(
    (a, b) => new Date(a.observedAt) - new Date(b.observedAt),
  );

  for (const obs of ordered) {
    if (obs.kind !== "purchase-record") continue;
    for (const line of obs.accepted ?? []) {
      if (line.landedUnitCents == null) continue;
      if (line.variant) {
        const existing = realCosts[line.partId];
        realCosts[line.partId] =
          typeof existing === "object" && existing !== null ? existing : {};
        realCosts[line.partId][line.variant] = line.landedUnitCents;
      } else {
        realCosts[line.partId] = line.landedUnitCents;
      }
    }
  }
  return realCosts;
}
