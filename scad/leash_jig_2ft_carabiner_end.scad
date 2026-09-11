// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// 2-foot leash, carabiner end. Same as the cobra end but second square's
// inner edge is 3" from the strap end (one inch less than the cobra end).

include <lib/leash-jig.scad>

$fn = 64;

inner_edge_in = 3;
inner_edge = inner_edge_in * inch;                       // 76.2

// End square flush with the strap end + a second square `inner_edge` in.
jig_len = inner_edge + edge_to_center + hole_pitch + edge_to_center;  // 101.0

leash_jig(
    length  = jig_len,
    hole_ys = concat(end_square_rows(), inset_square_rows(inner_edge))
);
