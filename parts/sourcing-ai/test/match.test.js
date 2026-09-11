// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// The deterministic half of matching, which is what keeps most reorder lines
// away from the model entirely. No API calls here by design.

import { test } from "node:test";
import assert from "node:assert/strict";

import { normalize, matchDeterministic } from "../match.js";

test("normalize collapses separator and case noise", () => {
  assert.equal(normalize("Chicago-Screw_POST  (brass)"), "chicago screw post brass");
  assert.equal(normalize("M5x10 Button-Head"), "m5x10 button head");
});

test("a recorded alias wins immediately", () => {
  const aliases = {
    "chgo scrw pst 100pk": { partId: "chicago-screw-post" },
  };
  const hit = matchDeterministic("CHGO SCRW PST 100PK", aliases);
  assert.equal(hit.partId, "chicago-screw-post");
  assert.equal(hit.via, "alias");
});

test("an alias carries its variant through", () => {
  const aliases = {
    "biothane 1 inch black": { partId: "biothane-strap", variant: "25mm" },
  };
  const hit = matchDeterministic("BioThane 1 inch black", aliases);
  assert.equal(hit.variant, "25mm");
});

test("a description that is a catalog id resolves without the model", () => {
  const hit = matchDeterministic("chicago-screw-post");
  assert.equal(hit.partId, "chicago-screw-post");
  assert.equal(hit.confidence, "high");
});

test("a description containing a catalog id resolves too", () => {
  const hit = matchDeterministic("Reorder: nfc-tag (waterproof)");
  assert.equal(hit.partId, "nfc-tag");
});

test("the catalog's own part name resolves", () => {
  const hit = matchDeterministic("PETG filament");
  assert.equal(hit.partId, "petg-filament");
});

test("genuinely novel supplier wording is left to the model", () => {
  assert.equal(matchDeterministic("BRS BARREL POST 1/4IN BX100"), null);
});

test("empty input matches nothing rather than guessing", () => {
  assert.equal(matchDeterministic(""), null);
  assert.equal(matchDeterministic("   "), null);
});
