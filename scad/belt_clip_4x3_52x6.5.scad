// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
// Free for personal use. Commercial use requires a separate license.

include <lib/presets.scad>
use <lib/belt-clip.scad>

$fn = 64;

// 4 cols (along belt) x 3 rows: 52mm belt, 6.5mm thick.
belt_clip(kanix_grid_4x3,
          belt_width      = 52,
          belt_thickness  = 6.5,
          plate_thickness = 4);
