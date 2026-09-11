// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
// Free for personal use. Commercial use requires a separate license.
//
// Print arrangement: 8x kanix_plate_3x2_38x5.3, nested two columns deep.
//
// This reproduces the plate layout from kanix_plate_3x2_38x5.3.3mf as source
// rather than as baked mesh, so the arrangement survives a change to the part.
// Edit the part in kanix_plate_3x2_38x5.3.scad and re-render this; the eight
// copies follow. Renders to a 246.96 x 222.23 x 10.30 mm build.
//
// ── The nest ─────────────────────────────────────────────────────────────────
// Each plate is 52.1 wide x 129.4 long. They lie rotated 90 degrees, so the
// 52.1 mm edge runs along Y and four stack per column at a 53.1 mm pitch —
// a 1.0 mm gap between neighbours.
//
// The two columns are rotated OPPOSITE ways (+90 vs -90), which is what makes
// the pack tight: the plates are asymmetric along their length, so facing them
// head-to-toe lets the columns overlap in X by 11.8 mm rather than sitting
// beside each other. Column B is also staggered -10.826 mm in Y so the
// overlapping ends interleave instead of colliding. Flip either column to the
// same rotation and they will not fit.
//
// ── Provenance of the numbers ────────────────────────────────────────────────
// Taken from the 3MF's eight build-item transforms. Those act on a mesh Bambu
// Studio had recentred (model_settings.config records source_offset_y =
// -14.05, source_offset_z = 5.15), whereas this part sits at the OpenSCAD
// origin with its underside on Z=0. The offset is folded out below, which is
// why every Z here is 0 and the X values differ from the raw 3MF ones by
// +/-14.05. Do not copy the raw 3MF translations in directly — they will float
// the parts 5.15 mm off the bed and shift each column sideways.

include <../lib/presets.scad>
use <../lib/kanix-plate.scad>

// One plate. Parameters must track kanix_plate_3x2_38x5.3.scad — that file is
// the single plate's definition, this is only its arrangement.
module kanix_plate_3x2_38x5_3() {
    kanix_plate_from_presets(kanix_grid_3x2, kanix_belt_38x5_3,
                             middle_clip_male_shrink = 0.2,
                             latch_bump_d = 5);
}

// [x, y, rotation about Z] per copy, in bed coordinates.
// Column A rotated +90, column B rotated -90 and staggered in Y.
arrangement = [
    [  54.682165,  64.626897,  90 ],
    [  54.682165, 117.726895,  90 ],
    [  54.682165, 170.826893,  90 ],
    [  54.682165, 223.926900,  90 ],
    [ 200.339336,  53.801153, -90 ],
    [ 200.339336, 106.901159, -90 ],
    [ 200.339336, 160.001157, -90 ],
    [ 200.339336, 213.101156, -90 ],
];

for (item = arrangement)
    translate([item[0], item[1], 0])
        rotate([0, 0, item[2]])
            kanix_plate_3x2_38x5_3();
