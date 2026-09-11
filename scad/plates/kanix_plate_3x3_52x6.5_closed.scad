// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
// Free for personal use. Commercial use requires a separate license.
//
// Render fixture: Kanix clip (CLOSED view for the belt editor 3D scene) —
// 3x3 grid, 52x6.5mm belt. Print-friendly open variant lives at
// kanix_plate_3x3_52x6.5.scad; this one is display-only.

include <../lib/presets.scad>
use <../lib/kanix-plate.scad>

kanix_plate_from_presets(kanix_grid_3x3, kanix_belt_52x6_5, view = "closed", middle_clip_male_shrink = 0.2);
