// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
// Free for personal use. Commercial use requires a separate license.
//
// Render fixture: Kanix clip — 3x2 grid, 38mm belt height, 5.3mm belt thickness.

include <../lib/presets.scad>
use <../lib/kanix-plate.scad>

// latch_bump_d overrides the auto-size (which would give 3.71 on this 5.3mm
// belt). At 5mm the bump spans all but 0.15mm of the latch block's height —
// the recess lips print as knife edges. Deliberate; tune here.
kanix_plate_from_presets(kanix_grid_3x2, kanix_belt_38x5_3, middle_clip_male_shrink = 0.2,
                         latch_bump_d = 5);
