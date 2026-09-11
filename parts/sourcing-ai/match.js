// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// match.js — map supplier wording onto catalog part ids.
//
// A supplier calls it "CHICAGO SCREW POST BRS 1/4 100PK". The catalog calls it
// `chicago-screw-post`. Something has to bridge that, and the bridge is where
// a cost catalog quietly goes wrong: match the wrong part and you have attached
// a real price to the wrong thing, which is worse than having no price at all.
//
// ── Deterministic first, model second ────────────────────────────────────────
// Most lines on a reorder are things we have bought before, and those resolve
// by exact id or a recorded alias with no API call, no latency, and no chance
// of a plausible-but-wrong answer. Only genuinely novel wording goes to the
// model, in ONE batched call. Sending every line to an LLM would be slower,
// costlier, and less reliable than a dictionary lookup for the lines a
// dictionary already answers.
//
// Aliases accumulate: when a model match is confirmed, record the alias so that
// wording resolves deterministically forever after. The model's job is the
// long tail, and the long tail should shrink.

import { parts, getPart } from "kanix-parts-catalog";
import { MATCH_SCHEMA } from "./schemas.js";
import { extractStructured } from "./client.js";

/**
 * Normalise supplier text for comparison: case, punctuation, and separator
 * noise carry no meaning here, and collapsing them turns a dozen spellings of
 * the same thing into one key.
 */
export function normalize(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Try to resolve a description without calling the model.
 *
 * @param {string} description
 * @param {Record<string,{partId:string,variant?:string}>} [aliases]
 * @returns {{partId: string, variant: string|null, confidence: string, via: string}|null}
 */
export function matchDeterministic(description, aliases = {}) {
  const key = normalize(description);
  if (!key) return null;

  // 1. A recorded alias — a human already confirmed this exact wording.
  const alias = aliases[key];
  if (alias) {
    return {
      partId: alias.partId,
      variant: alias.variant ?? null,
      confidence: "high",
      via: "alias",
    };
  }

  // 2. The description IS a part id, or contains one verbatim. Reorder exports
  //    and our own notes often carry the id straight through.
  for (const part of parts) {
    const idKey = normalize(part.id);
    if (key === idKey) {
      return { partId: part.id, variant: null, confidence: "high", via: "exact-id" };
    }
  }
  for (const part of parts) {
    const idKey = normalize(part.id);
    if (key.includes(idKey)) {
      return { partId: part.id, variant: null, confidence: "high", via: "id-substring" };
    }
  }

  // 3. The description is exactly the catalog's own name for the part.
  for (const part of parts) {
    if (key === normalize(part.name)) {
      return { partId: part.id, variant: null, confidence: "high", via: "exact-name" };
    }
  }

  return null;
}

/**
 * Resolve every description to a part id: deterministic where possible, one
 * batched model call for the rest.
 *
 * @param {string[]} descriptions
 * @param {Object} args
 * @param {Object} args.config
 * @param {Record<string,Object>} [args.aliases]
 * @returns {Promise<Map<string, Object>>} description → match (or null match)
 */
export async function matchDescriptions(descriptions, { config, aliases = {} }) {
  const results = new Map();
  const unresolved = [];

  for (const description of descriptions) {
    const hit = matchDeterministic(description, aliases);
    if (hit) results.set(description, hit);
    else unresolved.push(description);
  }

  if (unresolved.length === 0) return results;

  const catalogue = parts.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category,
    unit: p.unit,
    variants: p.variants?.map((v) => ({ id: v.id, label: v.label })) ?? [],
  }));

  const system =
    "You map a supplier's wording for a purchased item onto an id in a fixed " +
    "parts catalog.\n\n" +
    "The catalog is closed: return an id exactly as it appears in it, or an " +
    "empty string. Never invent an id, and never bend a description to fit a " +
    "part it is not. An unmatched line is cheap — a human resolves it in " +
    "seconds. A wrongly matched line attaches a real price to the wrong part " +
    "and is not caught until the costs are already wrong, so when two parts " +
    "are both plausible, return an empty id and say so in the reasoning.\n\n" +
    "Watch for the halves: this catalog prices each side of a Chicago screw " +
    "and each half of a rivet separately, so 'chicago screw' as a complete " +
    "fastener is an assembly, not a leaf, and does not appear here. Match such " +
    "a line to the post, and note that the cap needs its own line.\n\n" +
    "Set confidence honestly: high only when the mapping is unambiguous.";

  const content = [
    {
      type: "text",
      text:
        `Catalog:\n${JSON.stringify(catalogue, null, 2)}\n\n` +
        `Descriptions to match:\n${JSON.stringify(unresolved, null, 2)}\n\n` +
        "Return one entry per description, in the same order.",
    },
  ];

  const { matches } = await extractStructured({
    config,
    system,
    content,
    schema: MATCH_SCHEMA,
  });

  const byDescription = new Map(matches.map((m) => [m.description, m]));
  const knownIds = new Set(parts.map((p) => p.id));

  for (const description of unresolved) {
    const m = byDescription.get(description);
    // Guard the model's answer against the catalog. A schema enforces shape,
    // not truth — an id that does not exist must never reach the cost record.
    if (!m || !m.partId || !knownIds.has(m.partId)) {
      results.set(description, {
        partId: null,
        variant: null,
        confidence: "low",
        via: "unmatched",
        reasoning:
          m?.partId && !knownIds.has(m.partId)
            ? `Model proposed "${m.partId}", which is not in the catalog — rejected.`
            : (m?.reasoning ?? "No catalog part matched."),
      });
      continue;
    }
    const part = getPart(m.partId);
    const variant = m.variant || null;
    // Same guard for variants: a real part with an imaginary variant would
    // price at the wrong flavour.
    const variantValid = !variant || part?.variants?.some((v) => v.id === variant);
    results.set(description, {
      partId: m.partId,
      variant: variantValid ? variant : null,
      confidence: variantValid ? m.confidence : "low",
      via: "model",
      reasoning: variantValid
        ? m.reasoning
        : `${m.reasoning} (Proposed variant "${variant}" is not defined on ${m.partId} — dropped.)`,
    });
  }

  return results;
}
