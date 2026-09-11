// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
// Free for personal use. Commercial use requires a separate license.
//
// Assembly fixture: Kanix clip — 3x2 grid, 38mm belt height, 5.3mm thickness.
// Flat, folded, and folded-without-the-end-section side by side.
//
// Deliberately NOT the shipped fixture: attachments.ts points the belt-plate
// download at plates/kanix_plate_3x2_38x5.3.stl, so the extra bodies live here
// where they can render on both F5 and F6 without ending up in that download.

include <../lib/presets.scad>
use <../lib/kanix-plate.scad>

pitch = kanix_grid_plate_w(3) + 20;

// // Flat, as printed. Same tuning as the shipped fixture so the joint matches.
// kanix_plate_from_presets(kanix_grid_3x2, kanix_belt_38x5_3, middle_clip_male_shrink = 0.2,
//                          latch_bump_d = 5);

// // Folded.
// translate([pitch, 0, 0])
// kanix_plate_from_presets(kanix_grid_3x2, kanix_belt_38x5_3, view = "closed", middle_clip_male_shrink = 0.2,
//                          latch_bump_d = 5);

// Folded with the latch-ear end section left off, to see into the lap joint.
translate([pitch * 2, 0, 0])
kanix_plate_from_presets(kanix_grid_3x2, kanix_belt_38x5_3, view = "closed_no_end", middle_clip_male_shrink = 0.2, latch_bump_d = 5);
