// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
// Free for personal use. Commercial use requires a separate license.
//
// BOSL2-compatible named anchor constructor.
//
// Returns [name, pos, orient, spin] — the same format as BOSL2's named_anchor().
// This lightweight shim avoids pulling in BOSL2/std.scad (which overrides
// cube/cylinder/sphere and breaks non-BOSL2 geometry). Modules that already
// include BOSL2 can skip this file — the signatures are identical.
//
// Usage:
//   include <anchors.scad>
//   anchors = [ named_anchor("bolt_1_1", [0, 0, 0], [0,0,1]) ];

function named_anchor(name, pos, orient=[0,0,1], spin=0) = [name, pos, orient, spin];
