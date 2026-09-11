// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// client.js — the one place this package talks to Claude.
//
// Everything funnels through `extractStructured`, which sends a schema-
// constrained request and hands back parsed, validated JSON. Callers never see
// content blocks, stop reasons, or retry logic.

import Anthropic from "@anthropic-ai/sdk";

/**
 * The client resolves credentials itself, in the SDK's own order:
 * ANTHROPIC_API_KEY, then ANTHROPIC_AUTH_TOKEN, then an `ant auth login`
 * profile. Passing a key explicitly would break the profile path for anyone
 * who authenticated that way.
 */
const client = new Anthropic();

/**
 * Run one schema-constrained extraction.
 *
 * @param {Object} args
 * @param {Object} args.config          From loadConfig().
 * @param {string} args.system          System prompt.
 * @param {Array}  args.content         User-turn content blocks.
 * @param {Object} args.schema          JSON schema for the response.
 * @param {Array}  [args.tools]         Server tools (e.g. web_fetch).
 * @returns {Promise<Object>} The parsed, schema-valid object.
 */
export async function extractStructured({ config, system, content, schema, tools }) {
  const request = {
    model: config.model,
    max_tokens: config.maxTokens,
    system,
    messages: [{ role: "user", content }],
    output_config: {
      effort: config.effort,
      format: { type: "json_schema", schema },
    },
  };
  if (tools?.length) request.tools = tools;

  const response = await send(request, config);

  // Check why generation stopped BEFORE reading content. A refusal returns a
  // successful 200 with empty or partial content; indexing straight into
  // content[0] would turn that into a confusing TypeError instead of the
  // actionable message below.
  if (response.stop_reason === "refusal") {
    throw new ExtractionError(
      "Claude declined this request" +
        (response.stop_details?.category ? ` (${response.stop_details.category})` : "") +
        ". This is unusual for purchase documents — check the input is the " +
        "document you meant to send.",
    );
  }
  if (response.stop_reason === "max_tokens") {
    throw new ExtractionError(
      "Extraction hit the output token cap, so the result is truncated and " +
        "unsafe to trust. Split the document and re-run.",
    );
  }

  const text = response.content.find((b) => b.type === "text")?.text;
  if (!text) {
    throw new ExtractionError(
      `Claude returned no text block (stop_reason: ${response.stop_reason}).`,
    );
  }

  try {
    return JSON.parse(text);
  } catch (err) {
    throw new ExtractionError(`Claude's response was not valid JSON: ${err.message}`);
  }
}

/**
 * Send the request, with server-side fallbacks when enabled.
 *
 * Fallbacks live on the beta endpoint. If that combination is ever rejected,
 * one retry without it is better than failing a batch of invoices over a beta
 * parameter that is not load-bearing for this tool.
 */
async function send(request, config) {
  if (!config.useFallbacks) return client.messages.create(request);

  try {
    return await client.beta.messages.create({
      ...request,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  } catch (err) {
    if (err?.status === 400 && /fallback/i.test(err?.message ?? "")) {
      console.warn(
        "WARN: server-side fallbacks rejected by the API; retrying without them. " +
          "Set KANIX_AI_FALLBACKS=0 to skip this attempt.",
      );
      return client.messages.create(request);
    }
    throw err;
  }
}

export class ExtractionError extends Error {
  constructor(message) {
    super(message);
    this.name = "ExtractionError";
    this.exitCode = 65; // EX_DATAERR
  }
}
