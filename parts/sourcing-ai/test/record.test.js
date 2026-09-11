// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// Everything downstream of the API call: taking an extraction plus its matches
// and turning them into a stored cost. Uses fixed extraction objects rather
// than live calls, so the gatekeeping logic is tested deterministically — this
// is the code that decides what is trustworthy enough to store.

import { test } from "node:test";
import assert from "node:assert/strict";

import { buildRecord, deriveRealCosts } from "../record.js";

const matchesFor = (entries) => new Map(Object.entries(entries));

test("a clean purchase record produces landed costs", () => {
  const record = buildRecord({
    kind: "purchase-record",
    sourceRef: "invoice.pdf",
    extraction: {
      supplier: "BuckleGuy",
      currency: "USD",
      lines: [
        {
          description: "Chicago screw post, brass",
          quantity: 100,
          unit: "each",
          unitPriceCents: 5,
          extendedPriceCents: 500,
          confidence: "high",
          notes: "",
        },
      ],
      shippingCents: 500,
      taxCents: 0,
      otherFeesCents: 0,
      discountCents: 0,
      documentTotalCents: 1000,
    },
    matches: matchesFor({
      "Chicago screw post, brass": {
        partId: "chicago-screw-post",
        variant: null,
        confidence: "high",
        via: "model",
      },
    }),
  });

  assert.equal(record.accepted.length, 1);
  assert.equal(record.held.length, 0);
  // $5 of screws + $5 of freight over 100 units = 10c each, double the sticker.
  assert.equal(record.accepted[0].landedUnitCents, 10);
  assert.equal(record.reconciliation.balanced, true);
});

test("an unmatched line is held, never stored", () => {
  const record = buildRecord({
    kind: "purchase-record",
    sourceRef: "invoice.pdf",
    extraction: {
      lines: [
        {
          description: "MYSTERY WIDGET 4000",
          quantity: 5,
          unit: "each",
          unitPriceCents: 100,
          extendedPriceCents: 500,
          confidence: "high",
          notes: "",
        },
      ],
      shippingCents: 0,
      documentTotalCents: 500,
    },
    matches: matchesFor({
      "MYSTERY WIDGET 4000": {
        partId: null,
        variant: null,
        confidence: "low",
        via: "unmatched",
        reasoning: "No catalog part matched.",
      },
    }),
  });

  assert.equal(record.accepted.length, 0);
  assert.equal(record.held.length, 1);
  assert.match(record.held[0].reason, /No catalog part matched/);
});

test("low confidence on either step holds the line", () => {
  const base = (lineConfidence, matchConfidence) =>
    buildRecord({
      kind: "purchase-record",
      sourceRef: "invoice.pdf",
      extraction: {
        lines: [
          {
            description: "smudged line",
            quantity: 1,
            unit: "each",
            unitPriceCents: 100,
            extendedPriceCents: 100,
            confidence: lineConfidence,
            notes: "",
          },
        ],
        shippingCents: 0,
        documentTotalCents: 100,
      },
      matches: matchesFor({
        "smudged line": {
          partId: "nfc-tag",
          variant: null,
          confidence: matchConfidence,
          via: "model",
        },
      }),
    });

  // Reading it badly is disqualifying...
  assert.equal(base("low", "high").held.length, 1);
  // ...and so is identifying it badly. A record is only as good as its weakest step.
  assert.equal(base("high", "low").held.length, 1);
  assert.equal(base("high", "high").accepted.length, 1);
});

test("a listing is not presented as a landed cost", () => {
  const record = buildRecord({
    kind: "listing",
    sourceRef: "https://example.com/p/1",
    extraction: {
      supplier: "Example",
      lines: [
        {
          description: "NFC tag",
          quantity: 100,
          unit: "each",
          unitPriceCents: 30,
          extendedPriceCents: 3000,
          confidence: "high",
          notes: "",
        },
      ],
    },
    matches: matchesFor({
      "NFC tag": { partId: "nfc-tag", variant: null, confidence: "high", via: "model" },
    }),
  });

  assert.equal(record.totals, null, "an asking price has no freight to allocate");
  assert.equal(record.accepted[0].landedUnitCents, undefined);
});

test("a mismatched total is flagged rather than quietly corrected", () => {
  const record = buildRecord({
    kind: "purchase-record",
    sourceRef: "invoice.pdf",
    extraction: {
      lines: [
        {
          description: "NFC tag",
          quantity: 10,
          unit: "each",
          unitPriceCents: 30,
          extendedPriceCents: 300,
          confidence: "high",
          notes: "",
        },
      ],
      shippingCents: 0,
      documentTotalCents: 9999, // disagrees with the lines
    },
    matches: matchesFor({
      "NFC tag": { partId: "nfc-tag", variant: null, confidence: "high", via: "model" },
    }),
  });

  assert.equal(record.reconciliation.balanced, false);
  assert.match(record.reconciliation.note, /Re-check the document/);
});

test("only purchase records set a real cost; listings and notes do not", () => {
  const realCosts = deriveRealCosts([
    {
      observedAt: "2026-01-01T00:00:00Z",
      kind: "listing",
      accepted: [{ partId: "nfc-tag", landedUnitCents: 99 }],
    },
    {
      observedAt: "2026-02-01T00:00:00Z",
      kind: "purchase-record",
      accepted: [{ partId: "nfc-tag", landedUnitCents: 28 }],
    },
  ]);

  assert.deepEqual(realCosts, { "nfc-tag": 28 });
});

test("the most recent purchase wins", () => {
  const realCosts = deriveRealCosts([
    {
      observedAt: "2026-02-01T00:00:00Z",
      kind: "purchase-record",
      accepted: [{ partId: "nfc-tag", landedUnitCents: 28 }],
    },
    {
      observedAt: "2026-01-01T00:00:00Z", // older, listed second
      kind: "purchase-record",
      accepted: [{ partId: "nfc-tag", landedUnitCents: 45 }],
    },
  ]);

  assert.equal(realCosts["nfc-tag"], 28, "prices move; the newest purchase is the best estimate");
});

test("variant-priced parts accumulate per variant", () => {
  const realCosts = deriveRealCosts([
    {
      observedAt: "2026-01-01T00:00:00Z",
      kind: "purchase-record",
      accepted: [{ partId: "biothane-strap", variant: "19mm", landedUnitCents: 78 }],
    },
    {
      observedAt: "2026-02-01T00:00:00Z",
      kind: "purchase-record",
      accepted: [{ partId: "biothane-strap", variant: "25mm", landedUnitCents: 96 }],
    },
  ]);

  assert.deepEqual(realCosts["biothane-strap"], { "19mm": 78, "25mm": 96 });
});
