// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// D-ring jig for 25 mm BioThane, 75 mm total. Two 4-hole squares, one flush
// with each end of the jig.

include <lib/leash-jig.scad>

$fn = 64;

jig_len = 75;

// Top-end square: rows measured down from the top end.
top_first_row = jig_len - edge_to_center - hole_pitch;

rotate([180, 0, 0])
    leash_jig(
        length  = jig_len,
        hole_ys = concat(end_square_rows(), square_rows(top_first_row))
    );
