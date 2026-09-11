// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// The landed-cost math is the part of this package that must never be wrong.
// An extraction mistake gets caught by a human reading the summary; a rounding
// bug is invisible and silently poisons every cost downstream.

import { test } from "node:test";
import assert from "node:assert/strict";

import { computeLandedCosts } from "../landed.js";

test("freight is spread pro-rata by line value", () => {
  const result = computeLandedCosts({
    lines: [
      { partId: "swivel-carabiner-1305tn-d", qty: 100, unitPriceCents: 200 }, // $200
      { partId: "chicago-screw-post", qty: 1000, unitPriceCents: 5 }, //          $50
    ],
    shippingCents: 5000, // $50 freight on a $250 order
  });

  // 80/20 split of the value, so 80/20 of the freight.
  assert.equal(result.lines[0].allocatedOverheadCents, 4000);
  assert.equal(result.lines[1].allocatedOverheadCents, 1000);
  // The carabiner really cost $2.40, not the $2.00 on the sticker.
  assert.equal(result.lines[0].landedUnitCents, 240);
  assert.equal(result.lines[1].landedUnitCents, 6);
  assert.equal(result.totalCents, 30000);
});

test("allocations always reconcile to the overhead total, to the cent", () => {
  // Three equal lines splitting 100 cents is the classic rounding trap: naive
  // per-line rounding gives 33+33+33 and loses a penny.
  const result = computeLandedCosts({
    lines: [
      { partId: "a", qty: 1, unitPriceCents: 100 },
      { partId: "b", qty: 1, unitPriceCents: 100 },
      { partId: "c", qty: 1, unitPriceCents: 100 },
    ],
    shippingCents: 100,
  });

  const allocated = result.lines.reduce((s, l) => s + l.allocatedOverheadCents, 0);
  assert.equal(allocated, 100, "allocations must sum to exactly the overhead");
  assert.equal(result.totalCents, 400);
});

test("awkward ratios still reconcile exactly", () => {
  const result = computeLandedCosts({
    lines: [
      { partId: "a", qty: 7, unitPriceCents: 13 },
      { partId: "b", qty: 3, unitPriceCents: 297 },
      { partId: "c", qty: 11, unitPriceCents: 41 },
    ],
    shippingCents: 1337,
    taxCents: 719,
    otherFeesCents: 3,
  });

  const allocated = result.lines.reduce((s, l) => s + l.allocatedOverheadCents, 0);
  assert.equal(allocated, 1337 + 719 + 3);
  assert.equal(result.totalCents, result.subtotalCents + result.overheadCents);
});

test("quantity basis is available for bulk-dominated orders", () => {
  // A cheap heavy item and an expensive light one. By value the filament would
  // absorb almost no freight, which is wrong when freight tracks weight.
  const byValue = computeLandedCosts({
    lines: [
      { partId: "petg-filament", qty: 1000, unitPriceCents: 2 }, // $20, heavy
      { partId: "nfc-tag", qty: 10, unitPriceCents: 500 }, //        $50, light
    ],
    shippingCents: 3000,
  });
  const byQuantity = computeLandedCosts({
    lines: [
      { partId: "petg-filament", qty: 1000, unitPriceCents: 2 },
      { partId: "nfc-tag", qty: 10, unitPriceCents: 500 },
    ],
    shippingCents: 3000,
    basis: "quantity",
  });

  assert.ok(
    byQuantity.lines[0].allocatedOverheadCents > byValue.lines[0].allocatedOverheadCents,
    "quantity basis must push freight onto the bulky line",
  );
  assert.equal(
    byQuantity.lines.reduce((s, l) => s + l.allocatedOverheadCents, 0),
    3000,
  );
});

test("a discount claws overhead back without breaking reconciliation", () => {
  const result = computeLandedCosts({
    lines: [
      { partId: "a", qty: 3, unitPriceCents: 100 },
      { partId: "b", qty: 3, unitPriceCents: 100 },
    ],
    shippingCents: 500,
    discountCents: 701, // net overhead is negative
  });

  assert.equal(result.overheadCents, -201);
  assert.equal(
    result.lines.reduce((s, l) => s + l.allocatedOverheadCents, 0),
    -201,
  );
});

test("a zero-value order still carries its freight", () => {
  // Free samples are not free — someone paid to ship them.
  const result = computeLandedCosts({
    lines: [
      { partId: "a", qty: 10, unitPriceCents: 0 },
      { partId: "b", qty: 10, unitPriceCents: 0 },
    ],
    shippingCents: 2000,
  });

  assert.equal(result.lines[0].allocatedOverheadCents, 1000);
  assert.equal(result.lines[0].landedUnitCents, 100);
});

test("a zero-quantity line is rejected rather than costed", () => {
  assert.throws(
    () =>
      computeLandedCosts({
        lines: [{ partId: "a", qty: 0, unitPriceCents: 100 }],
        shippingCents: 100,
      }),
    /qty 0/,
    "dividing overhead by nothing received must fail loudly, not produce Infinity",
  );
});

test("an empty order is rejected", () => {
  assert.throws(() => computeLandedCosts({ lines: [] }), /no lines/);
});

test("an unknown allocation basis is rejected", () => {
  assert.throws(
    () =>
      computeLandedCosts({
        lines: [{ partId: "a", qty: 1, unitPriceCents: 1 }],
        basis: "weight",
      }),
    /unknown basis/,
  );
});
