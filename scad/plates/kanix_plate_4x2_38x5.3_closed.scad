// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
// Free for personal use. Commercial use requires a separate license.
//
// Render fixture: Kanix clip (CLOSED view for the belt editor 3D scene) —
// 4x2 grid, 38x5.3mm belt. Print-friendly open variant lives at
// kanix_plate_4x2_38x5.3.scad; this one is display-only.

include <../lib/presets.scad>
use <../lib/kanix-plate.scad>

kanix_plate_from_presets(kanix_grid_4x2, kanix_belt_38x5_3, view = "closed", middle_clip_male_shrink = 0.2);
