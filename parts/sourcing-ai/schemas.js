// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// schemas.js — the JSON schemas that constrain every extraction.
//
// These go to the API as `output_config.format`, so the model cannot return
// prose, a half-parsed table, or a number wrapped in a currency string. Every
// monetary field is an INTEGER NUMBER OF CENTS: floats invite 19.99 becoming
// 19.989999999999998, and a cost catalog that drifts by fractions of a cent
// across a few thousand parts is a cost catalog nobody trusts.
//
// The schemas deliberately include `confidence` and `sourceText` on extracted
// items. An extraction that silently guesses is worse than one that says it
// guessed — the CLI holds low-confidence rows back for review rather than
// writing them into the cost catalog.

/** Shared shape: one line item read off a purchase record or listing. */
const extractedLine = {
  type: "object",
  properties: {
    description: {
      type: "string",
      description: "The supplier's own wording for this line, copied verbatim.",
    },
    quantity: {
      type: "number",
      description:
        "Units received on this line. If the line is a pack ('box of 100'), " +
        "this is the total individual units, not the number of packs.",
    },
    unit: {
      type: "string",
      enum: ["each", "foot", "gram"],
      description:
        "The quantum `quantity` is counted in. Convert to the catalog's units: " +
        "metres and inches become feet, kilograms become grams.",
    },
    unitPriceCents: {
      type: "integer",
      description:
        "Price of ONE unit in cents, before shipping and tax. If the document " +
        "shows a pack price, divide it down to the individual unit.",
    },
    extendedPriceCents: {
      type: "integer",
      description: "Line total in cents as printed on the document, before shipping and tax.",
    },
    confidence: {
      type: "string",
      enum: ["high", "medium", "low"],
      description:
        "high = stated plainly on the document. medium = required a unit or " +
        "pack conversion. low = inferred, ambiguous, or partly illegible.",
    },
    notes: {
      type: "string",
      description: "Anything ambiguous a human should check. Empty string if nothing.",
    },
  },
  required: [
    "description",
    "quantity",
    "unit",
    "unitPriceCents",
    "extendedPriceCents",
    "confidence",
    "notes",
  ],
  additionalProperties: false,
};

/**
 * Mode 1 — purchase records. A receipt, invoice, or order confirmation, as a
 * PDF, a photo, or pasted text. This is the "exact cost" path: real money we
 * actually spent, including the freight that the sticker price hides.
 */
export const PURCHASE_RECORD_SCHEMA = {
  type: "object",
  properties: {
    supplier: { type: "string", description: "Merchant or vendor name as printed." },
    orderReference: {
      type: "string",
      description: "Order/invoice number as printed. Empty string if absent.",
    },
    orderDate: {
      type: "string",
      description: "Order date as ISO 8601 (YYYY-MM-DD). Empty string if absent.",
    },
    currency: {
      type: "string",
      description:
        "ISO 4217 code of the amounts on the document, e.g. USD. Report what " +
        "the document says; do not convert.",
    },
    lines: { type: "array", items: extractedLine },
    shippingCents: { type: "integer", description: "Shipping/freight total in cents. 0 if none." },
    taxCents: { type: "integer", description: "Tax total in cents. 0 if none." },
    otherFeesCents: {
      type: "integer",
      description: "Duty, handling, card, or other order-level fees in cents. 0 if none.",
    },
    discountCents: {
      type: "integer",
      description: "Order-level discount in cents, as a positive number. 0 if none.",
    },
    documentTotalCents: {
      type: "integer",
      description:
        "The grand total printed on the document, in cents. Used to check the " +
        "extraction against itself — report what is printed even if it does " +
        "not match the lines.",
    },
  },
  required: [
    "supplier",
    "orderReference",
    "orderDate",
    "currency",
    "lines",
    "shippingCents",
    "taxCents",
    "otherFeesCents",
    "discountCents",
    "documentTotalCents",
  ],
  additionalProperties: false,
};

/**
 * Mode 2 — supplier listings. A live product page for a part we buy. Gives a
 * current price to compare against what we last paid; it is an ASKING price,
 * not a landed cost, and the CLI records it as such.
 */
export const LISTING_SCHEMA = {
  type: "object",
  properties: {
    productName: { type: "string", description: "Product title as shown on the page." },
    supplier: { type: "string", description: "Merchant or brand selling it." },
    sku: { type: "string", description: "SKU/model number if shown. Empty string if absent." },
    currency: { type: "string", description: "ISO 4217 code of the listed price." },
    packPriceCents: { type: "integer", description: "Listed price for one pack, in cents." },
    packQuantity: {
      type: "number",
      description: "Individual units in one pack. 1 when sold singly.",
    },
    unit: { type: "string", enum: ["each", "foot", "gram"] },
    unitPriceCents: {
      type: "integer",
      description: "packPriceCents divided by packQuantity, in cents.",
    },
    inStock: { type: "boolean", description: "Whether the page indicates availability." },
    minimumOrderQuantity: {
      type: "number",
      description: "MOQ if stated, otherwise 0.",
    },
    shippingNote: {
      type: "string",
      description:
        "What the page says about shipping cost or lead time. Empty string if " +
        "it says nothing — do not guess.",
    },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    notes: { type: "string", description: "Caveats a human should check. Empty string if none." },
  },
  required: [
    "productName",
    "supplier",
    "sku",
    "currency",
    "packPriceCents",
    "packQuantity",
    "unit",
    "unitPriceCents",
    "inStock",
    "minimumOrderQuantity",
    "shippingNote",
    "confidence",
    "notes",
  ],
  additionalProperties: false,
};

/**
 * Mode 3 — free-form sourcing notes. "bought 500 carabiners at $1.85 plus $120
 * shipping from X, 5 week lead time." Structures what someone typed from
 * memory, which is how most real sourcing knowledge actually arrives.
 */
export const NOTE_SCHEMA = {
  type: "object",
  properties: {
    supplier: { type: "string", description: "Supplier named, or empty string if unstated." },
    lines: { type: "array", items: extractedLine },
    shippingCents: { type: "integer", description: "Shipping mentioned, in cents. 0 if unstated." },
    taxCents: { type: "integer", description: "Tax mentioned, in cents. 0 if unstated." },
    otherFeesCents: { type: "integer", description: "Other fees in cents. 0 if unstated." },
    discountCents: { type: "integer", description: "Discount in cents. 0 if unstated." },
    moq: { type: "number", description: "Minimum order quantity mentioned, else 0." },
    leadTimeDays: { type: "number", description: "Lead time in days if mentioned, else 0." },
    orderNote: {
      type: "string",
      description:
        "Ordering guidance worth keeping (price breaks, tooling charges, " +
        "seasonality). Empty string if none.",
    },
    unstated: {
      type: "array",
      items: { type: "string" },
      description:
        "Facts a cost record wants that the note did not supply. Name the gaps " +
        "rather than inventing values.",
    },
  },
  required: [
    "supplier",
    "lines",
    "shippingCents",
    "taxCents",
    "otherFeesCents",
    "discountCents",
    "moq",
    "leadTimeDays",
    "orderNote",
    "unstated",
  ],
  additionalProperties: false,
};

/**
 * The matching pass: map extracted descriptions onto catalog part ids. Run
 * only on the descriptions deterministic matching could not resolve — see
 * match.js for why that split matters.
 */
export const MATCH_SCHEMA = {
  type: "object",
  properties: {
    matches: {
      type: "array",
      items: {
        type: "object",
        properties: {
          description: { type: "string", description: "The supplier text being matched." },
          partId: {
            type: "string",
            description:
              "The catalog part id this is, or empty string if it matches none. " +
              "Must be copied exactly from the supplied catalog — never invented.",
          },
          variant: {
            type: "string",
            description: "Variant id when the part has variants, else empty string.",
          },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          reasoning: {
            type: "string",
            description: "One sentence on why this part, or why nothing matched.",
          },
        },
        required: ["description", "partId", "variant", "confidence", "reasoning"],
        additionalProperties: false,
      },
    },
  },
  required: ["matches"],
  additionalProperties: false,
};
