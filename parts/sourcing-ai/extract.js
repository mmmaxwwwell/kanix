// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// extract.js — the three ways sourcing knowledge actually arrives.
//
//   purchase record  What we really paid. A PDF, a photo of a receipt, or
//                    pasted order text. The only input that yields a true
//                    LANDED cost, because it is the only one carrying freight.
//   supplier listing A live product page. An ASKING price — useful for spotting
//                    drift and for parts we have not bought yet, but it is not
//                    what anything cost us.
//   free-form note   What someone remembers. Lowest fidelity, highest coverage,
//                    and often the only record that exists.
//
// Each mode returns raw extracted data. Matching to catalog ids and computing
// landed costs happen afterwards, in match.js and landed.js — extraction reads
// the document and nothing else.

import { readFile } from "node:fs/promises";
import { extname } from "node:path";

import { extractStructured, ExtractionError } from "./client.js";
import { PURCHASE_RECORD_SCHEMA, LISTING_SCHEMA, NOTE_SCHEMA } from "./schemas.js";

const IMAGE_MEDIA_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

const ACCURACY_RULES =
  "Rules that matter more than completeness:\n" +
  "- Every monetary value is an INTEGER NUMBER OF CENTS. $19.99 is 1999.\n" +
  "- Transcribe, do not compute. If a total is printed, report the printed " +
  "one even when it disagrees with the lines — the disagreement is a signal " +
  "worth surfacing, and silently 'fixing' it hides a real problem.\n" +
  "- Normalise pack quantities to individual units. A 'box of 100' at $12.00 " +
  "is quantity 100 at unitPriceCents 12, not quantity 1.\n" +
  "- Convert lengths to feet and masses to grams; leave counts as each.\n" +
  "- Shipping, tax, and fees are ORDER-level. Never fold them into a line " +
  "price; they are allocated separately downstream.\n" +
  "- If a field is absent, use 0 or an empty string. Do not estimate, and do " +
  "not carry a value over from a similar line.\n" +
  "- Mark a line low-confidence whenever it is illegible, ambiguous, or " +
  "inferred. A flagged line gets checked; a confident wrong line does not.";

/** Build the content block for a document, dispatching on file type. */
async function documentBlock(path) {
  const ext = extname(path).toLowerCase();
  const bytes = await readFile(path);

  if (ext === ".pdf") {
    return {
      type: "document",
      source: {
        type: "base64",
        media_type: "application/pdf",
        data: bytes.toString("base64"),
      },
    };
  }
  if (IMAGE_MEDIA_TYPES[ext]) {
    return {
      type: "image",
      source: {
        type: "base64",
        media_type: IMAGE_MEDIA_TYPES[ext],
        data: bytes.toString("base64"),
      },
    };
  }
  if ([".txt", ".md", ".csv", ".json", ""].includes(ext)) {
    return { type: "text", text: bytes.toString("utf8") };
  }
  throw new ExtractionError(
    `Unsupported file type "${ext}" for ${path}. ` +
      "Supported: .pdf, .png, .jpg, .jpeg, .gif, .webp, .txt, .md, .csv, .json.",
  );
}

/**
 * Mode 1 — purchase record.
 * @param {Object} args
 * @param {string} [args.path]  File to read (PDF, image, or text).
 * @param {string} [args.text]  Pasted document text, when there is no file.
 */
export async function extractPurchaseRecord({ config, path, text }) {
  const system =
    "You read purchase documents — invoices, receipts, order confirmations — " +
    "for a small manufacturer tracking what its parts really cost.\n\n" +
    "Extract exactly what the document says.\n\n" +
    ACCURACY_RULES;

  const blocks = [];
  // The document goes FIRST: Claude attends better to a document that precedes
  // the instruction about it than one that trails it.
  if (path) blocks.push(await documentBlock(path));
  else if (text) blocks.push({ type: "text", text });
  else throw new ExtractionError("extractPurchaseRecord needs a path or text.");

  blocks.push({
    type: "text",
    text:
      "Extract every line item from this purchase document, plus the " +
      "order-level shipping, tax, fees, discount, and printed grand total.",
  });

  return extractStructured({
    config,
    system,
    content: blocks,
    schema: PURCHASE_RECORD_SCHEMA,
  });
}

/**
 * Mode 2 — supplier listing. Claude fetches the page itself via the server-side
 * web_fetch tool, which only follows URLs already present in the conversation —
 * so the URL below is the only page it can reach.
 */
export async function extractListing({ config, url }) {
  if (!/^https?:\/\//i.test(url)) {
    throw new ExtractionError(`"${url}" is not an http(s) URL.`);
  }

  const system =
    "You read supplier product pages for a small manufacturer tracking part " +
    "costs.\n\n" +
    "Report the listed price as shown. This is an asking price, not a landed " +
    "cost: do not add shipping into it, and do not estimate a shipping figure " +
    "the page does not state.\n\n" +
    ACCURACY_RULES;

  return extractStructured({
    config,
    system,
    tools: [{ type: "web_fetch_20260209", name: "web_fetch" }],
    content: [
      {
        type: "text",
        text:
          `Fetch ${url} and extract the product, its listed price, the pack ` +
          "quantity, and the resulting per-unit price.",
      },
    ],
    schema: LISTING_SCHEMA,
  });
}

/** Mode 3 — free-form sourcing note. */
export async function extractNote({ config, text }) {
  if (!text?.trim()) throw new ExtractionError("extractNote needs some text.");

  const system =
    "You structure sourcing notes written from memory by someone who buys " +
    "parts for a small manufacturer.\n\n" +
    "Notes are terse and incomplete. Capture what is stated and list what is " +
    "not in `unstated` — a named gap gets filled later, whereas an invented " +
    "value silently becomes a wrong cost that nobody knows to question.\n\n" +
    ACCURACY_RULES;

  return extractStructured({
    config,
    system,
    content: [{ type: "text", text }],
    schema: NOTE_SCHEMA,
  });
}
