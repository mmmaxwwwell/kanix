// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// Handle (grip) loop punch jig. Two 4-hole squares: one flush with the strap
// end, the second 12" in. The strap folds square-onto-square so the eight
// punched holes collapse to four aligned stacks (one Chicago screw per stack),
// forming a ~6" finished grip loop. Same construction as the carabiner/cobra
// end jigs — only the inset differs.

include <lib/leash-jig.scad>

$fn = 64;

handle_inset_in = 12;                                    // grip-loop fold distance
inset = handle_inset_in * inch;                          // 304.8

// End square + a square whose inner edge sits `inset` from the end.
jig_len = inset + edge_to_center + hole_pitch + edge_to_center;   // 322.0

leash_jig(
    length  = jig_len,
    hole_ys = concat(end_square_rows(), inset_square_rows(inset))
);
