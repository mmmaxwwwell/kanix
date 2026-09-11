# kanix-sourcing-ai

Turns the messy ways sourcing knowledge actually arrives — a PDF invoice, a
photo of a receipt, a supplier's product page, a note someone typed from
memory — into **real landed part costs**, keyed to the public parts catalog and
written to the private costs package.

> Real costs never enter this repo. Everything this tool stores goes to
> [`parts/parts-costs-private/`](../cost-analysis/PRIVATE-COSTS.md).

## Why "landed"

The sticker price of a carabiner is not what that carabiner cost. Freight, tax,
and duty are real money spent to get the part onto the bench, and on low-value
high-bulk parts the freight can exceed the part itself. This tool spreads
order-level overhead across the lines of a purchase and divides down to a true
per-unit cost:

```
100 Chicago screw posts @ $0.05 = $5.00  +  $5.00 shipping
                                        →  $0.10 each landed, double the sticker
```

That is the number the cost analyses should be using, and it is only knowable
from a real purchase record.

## Three input modes

| Mode | Input | Gives you | Sets a real cost? |
|------|-------|-----------|-------------------|
| `--receipt` | Invoice / receipt / order confirmation — PDF, photo, or text | **Landed** unit cost, freight included | **Yes** |
| `--listing` | A supplier product-page URL | Current **asking** price, pack qty, MOQ | No |
| `--note` | Free-form text from memory | Structured supplier/price/lead-time record | No |

Only money actually spent sets a real cost. Listings and notes are recorded in
the observation log with full provenance — useful for price drift and for parts
not yet bought — but they never masquerade as what something cost.

## Usage

```bash
# Preview (the default — nothing is written)
node cli.js extract --receipt ~/invoices/buckleguy-2026-07.pdf
node cli.js extract --receipt ~/receipts/photo.jpg
node cli.js extract --listing https://www.buckleguy.com/some-part
node cli.js extract --note "bought 500 carabiners at \$1.85 + \$120 shipping from X, 5wk lead"

# Store it
node cli.js extract --receipt ~/invoices/buckleguy-2026-07.pdf --write

# Freight tracks weight, not price (filament, webbing by the roll)
node cli.js extract --receipt ~/invoices/filament.pdf --basis quantity
```

Credentials resolve the way the Anthropic SDK resolves them: `ANTHROPIC_API_KEY`,
then `ANTHROPIC_AUTH_TOKEN`, then an `ant auth login` profile. Nothing extra to
configure.

## What it refuses to do

The failure this package is built around is not "missed a line" — a human
catches that reading the summary. It is **a confident wrong number**, which
nobody catches until the costs are already wrong. So:

- **Arithmetic is code, not prompt.** The model reads documents; it never does
  our money math. Allocation lives in [`landed.js`](landed.js), is pure, and is
  tested to reconcile to the cent — including the rounding case where three
  lines splitting 100¢ would otherwise lose a penny.
- **Matching is deterministic first.** Lines that resolve by id or a recorded
  alias never reach the model. Only novel supplier wording does, in one batched
  call. See [`match.js`](match.js).
- **Model output is checked against the catalog.** A proposed part id that does
  not exist, or a variant not defined on that part, is rejected rather than
  stored.
- **Low confidence is held, not stored.** Confidence is the weaker of reading
  the line and identifying the part. Held rows are printed for review and
  written nowhere.
- **Totals are reconciled.** Extracted lines are checked against the printed
  grand total; a mismatch with no held lines is flagged for re-check rather than
  quietly "corrected".
- **Writing is opt-in.** The default prints what *would* be stored.

## Layout

| File | Role |
|------|------|
| [`cli.js`](cli.js) | Argument parsing, dispatch, summary output |
| [`extract.js`](extract.js) | The three extraction modes and their prompts |
| [`schemas.js`](schemas.js) | JSON schemas constraining every extraction |
| [`match.js`](match.js) | Supplier wording → catalog part id |
| [`landed.js`](landed.js) | Overhead allocation and landed unit cost (pure) |
| [`record.js`](record.js) | Gatekeeping, reconciliation, private-package writes |
| [`client.js`](client.js) | The single place this package calls Claude |
| [`config.js`](config.js) | Configuration, validated on startup |

## Tests

```bash
npm test
```

Covers the allocation math and the accept/hold gatekeeping — everything except
the API call itself. Extraction quality is judged by reading the preview, which
is why preview is the default.
