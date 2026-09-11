// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// landed.js — what a part ACTUALLY cost us, not what the sticker said.
//
// A purchase record gives per-line prices plus order-level overhead: shipping,
// tax, duty, handling. The sticker price of a carabiner is not what that
// carabiner cost — the freight to get it here is part of its cost, and on
// low-value / high-bulk parts the freight can exceed the part. This module
// spreads order-level overhead across the lines and divides down to a true
// landed unit cost.
//
// ── Why this is code and not a prompt ────────────────────────────────────────
// The model reads documents; it does not do our arithmetic. Extraction is a
// judgment task (what does this line item mean?) and belongs to the model.
// Allocation is a deterministic calculation with an exactness requirement, and
// belongs in code where it is testable and cannot drift. Money math that a
// language model performs is money math nobody can audit.
//
// ── Allocation basis ─────────────────────────────────────────────────────────
// Overhead is allocated pro-rata by extended line value (qty × unit price),
// which is the conventional basis and the right one when freight cost tracks
// order value. It is the wrong basis when freight tracks weight or volume — a
// $2/kg spool of filament and a $200 pouch of NFC tags do not deserve freight
// in proportion to price. Pass `basis: "quantity"` for those orders. There is
// no weight basis because purchase records rarely carry per-line weights; when
// they do, split the order and allocate each shipment separately.

/**
 * @typedef {Object} PurchaseLine
 * @property {string}  partId          Catalog part id this line resolves to.
 * @property {string} [variant]        Priced variant id, when the part has variants.
 * @property {number}  qty             Quantity received, in the part's unit.
 * @property {number}  unitPriceCents  Sticker price per unit, before overhead.
 * @property {string} [description]    Raw supplier text, kept for audit.
 */

/**
 * Allocate order-level overhead across lines and compute landed unit costs.
 *
 * @param {Object} order
 * @param {PurchaseLine[]} order.lines
 * @param {number} [order.shippingCents=0]
 * @param {number} [order.taxCents=0]
 * @param {number} [order.otherFeesCents=0]  Duty, handling, card fees.
 * @param {number} [order.discountCents=0]   Order-level discount; reduces overhead.
 * @param {"value"|"quantity"} [order.basis="value"]
 * @returns {{lines: Array, subtotalCents: number, overheadCents: number, totalCents: number, basis: string}}
 */
export function computeLandedCosts(order) {
  const {
    lines,
    shippingCents = 0,
    taxCents = 0,
    otherFeesCents = 0,
    discountCents = 0,
    basis = "value",
  } = order;

  if (!Array.isArray(lines) || lines.length === 0) {
    throw new Error("computeLandedCosts: order has no lines");
  }
  if (basis !== "value" && basis !== "quantity") {
    throw new Error(`computeLandedCosts: unknown basis "${basis}" (use "value" or "quantity")`);
  }

  for (const [i, line] of lines.entries()) {
    if (!line.partId) throw new Error(`computeLandedCosts: line ${i} has no partId`);
    if (!(line.qty > 0)) {
      throw new Error(
        `computeLandedCosts: line ${i} ("${line.partId}") has qty ${line.qty}; ` +
          "a landed unit cost is undefined when nothing was received",
      );
    }
    if (!Number.isFinite(line.unitPriceCents) || line.unitPriceCents < 0) {
      throw new Error(`computeLandedCosts: line ${i} ("${line.partId}") has an invalid unitPriceCents`);
    }
  }

  const extended = lines.map((l) => Math.round(l.qty * l.unitPriceCents));
  const subtotalCents = extended.reduce((a, b) => a + b, 0);
  const overheadCents = shippingCents + taxCents + otherFeesCents - discountCents;

  // Weights: extended value, or raw quantity when freight tracks bulk not price.
  const weights =
    basis === "quantity" ? lines.map((l) => l.qty) : extended.map((e) => e);
  const weightTotal = weights.reduce((a, b) => a + b, 0);

  // A zero-value order (all-free samples, or a fully discounted line) still has
  // real freight. Falling back to an even split keeps that cost visible instead
  // of dividing by zero and silently reporting the parts as free.
  const effectiveWeights =
    weightTotal > 0 ? weights : lines.map(() => 1);

  const allocations = allocateExact(overheadCents, effectiveWeights);

  const costedLines = lines.map((line, i) => {
    const extendedCents = extended[i];
    const allocatedOverheadCents = allocations[i];
    const landedExtendedCents = extendedCents + allocatedOverheadCents;
    return {
      partId: line.partId,
      variant: line.variant ?? null,
      description: line.description ?? null,
      qty: line.qty,
      unitPriceCents: line.unitPriceCents,
      extendedCents,
      allocatedOverheadCents,
      landedExtendedCents,
      // The number that matters: what one unit truly cost, freight included.
      // Kept fractional-free by rounding at the unit, since this is the value
      // that gets stored and multiplied by BOM quantities downstream.
      landedUnitCents: Math.round(landedExtendedCents / line.qty),
    };
  });

  return {
    lines: costedLines,
    subtotalCents,
    overheadCents,
    totalCents: subtotalCents + overheadCents,
    basis,
  };
}

/**
 * Split `total` across `weights` so the parts sum to EXACTLY `total`.
 *
 * Naive per-line rounding loses or invents cents: three lines splitting 100¢
 * evenly each round to 33¢ and the order silently loses a penny. Largest
 * remainder gives the leftover cents to the lines with the biggest fractional
 * claim, so the allocation reconciles to the invoice total — which is the
 * whole point of doing this in code.
 */
function allocateExact(total, weights) {
  const weightTotal = weights.reduce((a, b) => a + b, 0);
  if (weightTotal === 0) return weights.map(() => 0);

  const exact = weights.map((w) => (total * w) / weightTotal);
  const floors = exact.map((v) => Math.floor(v));
  let remainder = total - floors.reduce((a, b) => a + b, 0);

  // Hand out the leftover cents, biggest fractional part first. Ties break on
  // index so the result is deterministic — the same invoice always allocates
  // identically, which matters when re-running an extraction to verify it.
  const order = exact
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);

  const result = [...floors];
  // A negative remainder (net discount) claws cents back the same way.
  const step = remainder >= 0 ? 1 : -1;
  for (let k = 0; remainder !== 0; k++) {
    result[order[k % order.length].i] += step;
    remainder -= step;
  }
  return result;
}
