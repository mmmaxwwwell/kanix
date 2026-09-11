// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// Public entry point for the Kanix parts catalog.
//
// The catalog is a TREE: priced leaves (`parts.js`) plus the assemblies built
// from them (`assemblies.js`), linked by id and resolved by `tree.js`.
export { parts, getPart, exampleUnitCostCents } from "./parts.js";
export { assemblies, getAssembly } from "./assemblies.js";
export {
  resolve,
  allNodeIds,
  roots,
  rootsForProduct,
  costTree,
  flatten,
  validate,
} from "./tree.js";
