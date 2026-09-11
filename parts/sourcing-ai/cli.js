#!/usr/bin/env node
// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// cli.js — kanix-sourcing: turn purchase records, supplier listings, and
// free-form notes into real landed part costs.
//
// Writing is opt-in (`--write`). The default prints what WOULD be stored,
// because the destination is a cost catalog and an unreviewed extraction has
// no business landing in one unasked.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { loadConfig, ConfigError } from "./config.js";
import { extractPurchaseRecord, extractListing, extractNote } from "./extract.js";
import { matchDescriptions } from "./match.js";
import { buildRecord, writeRecord } from "./record.js";
import { ExtractionError } from "./client.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "output");
const PROOF_FILE = join(OUT_DIR, "run-summary.json");

const USAGE = `
kanix-sourcing — AI sourcing ingest for the Kanix parts catalog

USAGE
  kanix-sourcing extract --receipt <file>    Purchase record (PDF, image, or text)
  kanix-sourcing extract --receipt-text <s>  Purchase record pasted as text
  kanix-sourcing extract --listing <url>     Supplier product page
  kanix-sourcing extract --note <text>       Free-form sourcing note

OPTIONS
  --write            Write to the private costs package (default: preview only)
  --basis <b>        Overhead allocation: value (default) or quantity
  --effort <e>       Model effort: low|medium|high|xhigh|max (default: high)
  --json             Print the record as JSON instead of a summary
  -h, --help         Show this help

WHAT EACH MODE GIVES YOU
  --receipt  is the only mode that yields a true LANDED cost: shipping, tax,
             and fees are spread across the lines, so a part's cost includes
             the freight that got it here. This is real money we spent.
  --listing  is an ASKING price. Useful for price drift and for parts we have
             not bought yet; it is not what anything cost us.
  --note     is a recollection. Lowest fidelity, but often the only record.

Real costs are never written into this repo — they go to the private costs
package (see ../cost-analysis/PRIVATE-COSTS.md).
`.trim();

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") args.help = true;
    else if (a === "--write") args.write = true;
    else if (a === "--json") args.json = true;
    else if (a.startsWith("--")) args[a.slice(2)] = argv[++i];
    else args._.push(a);
  }
  return args;
}

const dollars = (cents) => `$${(cents / 100).toFixed(2)}`;

function printSummary(record) {
  console.log(`\n${record.kind} · ${record.sourceRef}`);
  if (record.supplier) console.log(`Supplier: ${record.supplier}`);
  if (record.orderReference) console.log(`Order:    ${record.orderReference}`);
  if (record.orderDate) console.log(`Date:     ${record.orderDate}`);
  if (record.currency && record.currency !== "USD") {
    console.log(
      `Currency: ${record.currency} — amounts are NOT converted; the catalog is USD-cents.`,
    );
  }

  if (record.accepted.length > 0) {
    console.log(`\nAccepted (${record.accepted.length}):`);
    for (const l of record.accepted) {
      const variant = l.variant ? ` (${l.variant})` : "";
      const qty = Number.isInteger(l.qty) ? l.qty : l.qty.toFixed(2);
      if (l.landedUnitCents != null) {
        const uplift = l.landedUnitCents - l.unitPriceCents;
        const upliftPct =
          l.unitPriceCents > 0 ? ` +${((uplift / l.unitPriceCents) * 100).toFixed(0)}%` : "";
        console.log(
          `  ${l.partId}${variant}  qty ${qty}  ` +
            `sticker ${dollars(l.unitPriceCents)} → landed ${dollars(l.landedUnitCents)}${upliftPct}`,
        );
      } else {
        console.log(`  ${l.partId}${variant}  qty ${qty}  ${dollars(l.unitPriceCents)}/unit`);
      }
    }
  }

  if (record.totals) {
    console.log(
      `\nSubtotal ${dollars(record.totals.subtotalCents)} + overhead ` +
        `${dollars(record.totals.overheadCents)} = ${dollars(record.totals.totalCents)} ` +
        `(allocated by ${record.totals.basis})`,
    );
  }
  if (record.reconciliation) {
    const mark = record.reconciliation.balanced ? "OK" : "CHECK";
    console.log(`Reconciliation [${mark}]: ${record.reconciliation.note}`);
  }

  if (record.held.length > 0) {
    console.log(`\nHeld for review (${record.held.length}) — NOT written:`);
    for (const h of record.held) {
      console.log(`  "${h.description}"`);
      console.log(`    ${h.reason}`);
    }
  }

  if (record.unstated?.length > 0) {
    console.log(`\nNot stated in the source:`);
    for (const u of record.unstated) console.log(`  - ${u}`);
  }
}

async function writeProof(status, executed, reason) {
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(
    PROOF_FILE,
    JSON.stringify(
      { status, executed, passed: executed, failed: status === "pass" ? 0 : 1, reason_if_zero: reason },
      null,
      2,
    ) + "\n",
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args._[0] !== "extract") {
    console.log(USAGE);
    process.exit(args.help ? 0 : 2);
  }

  const config = loadConfig({
    dryRun: !args.write,
    effort: args.effort,
  });

  let extraction;
  let kind;
  let sourceRef;

  if (args.receipt) {
    kind = "purchase-record";
    sourceRef = args.receipt;
    extraction = await extractPurchaseRecord({ config, path: args.receipt });
  } else if (args["receipt-text"]) {
    kind = "purchase-record";
    sourceRef = "(pasted text)";
    extraction = await extractPurchaseRecord({ config, text: args["receipt-text"] });
  } else if (args.listing) {
    kind = "listing";
    sourceRef = args.listing;
    const listing = await extractListing({ config, url: args.listing });
    // A listing describes one product, so normalise it into the same line shape
    // the other modes produce — downstream code then has one shape to handle.
    extraction = {
      supplier: listing.supplier,
      currency: listing.currency,
      lines: [
        {
          description: listing.productName,
          quantity: listing.packQuantity,
          unit: listing.unit,
          unitPriceCents: listing.unitPriceCents,
          extendedPriceCents: listing.packPriceCents,
          confidence: listing.confidence,
          notes: listing.notes,
        },
      ],
      moq: listing.minimumOrderQuantity,
      orderNote: [listing.sku && `SKU ${listing.sku}`, listing.shippingNote]
        .filter(Boolean)
        .join(" · "),
      unstated: listing.inStock ? [] : ["Listing did not show the item in stock."],
    };
  } else if (args.note) {
    kind = "note";
    sourceRef = "(free-form note)";
    extraction = await extractNote({ config, text: args.note });
  } else {
    console.error("Nothing to extract. Pass --receipt, --listing, or --note.\n");
    console.log(USAGE);
    process.exit(2);
  }

  const descriptions = (extraction.lines ?? []).map((l) => l.description);
  if (descriptions.length === 0) {
    // Zero lines out of a document that was supposed to have them is a failure,
    // not an empty success — the proof artifact says so rather than exiting 0
    // and letting a silent no-op look like a clean run.
    await writeProof("fail", 0, `Extraction of ${sourceRef} produced no line items`);
    console.error(`FAIL: no line items found in ${sourceRef}.`);
    process.exit(65);
  }

  const matches = await matchDescriptions(descriptions, { config });
  const record = buildRecord({
    extraction,
    matches,
    kind,
    sourceRef,
    basis: args.basis ?? "value",
  });

  if (args.json) console.log(JSON.stringify(record, null, 2));
  else printSummary(record);

  if (config.dryRun) {
    console.log(
      `\nPreview only — nothing written. Re-run with --write to store ` +
        `${record.accepted.length} cost(s) in the private package.`,
    );
  } else {
    const { logPath, partsUpdated } = await writeRecord(record, config);
    console.log(`\nWrote ${record.accepted.length} observation(s) to ${logPath}`);
    console.log(`${partsUpdated} part(s) now carry a real cost.`);
  }

  await writeProof("pass", record.accepted.length, "");
}

main().catch(async (err) => {
  if (err instanceof ConfigError || err instanceof ExtractionError) {
    console.error(`\n${err.message}`);
    await writeProof("fail", 0, err.message).catch(() => {});
    process.exit(err.exitCode);
  }
  console.error(err);
  await writeProof("fail", 0, String(err?.message ?? err)).catch(() => {});
  process.exit(1);
});
