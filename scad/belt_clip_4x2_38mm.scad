// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
// Free for personal use. Commercial use requires a separate license.

include <lib/presets.scad>
use <lib/belt-clip.scad>

$fn = 64;

// 4 cols (along belt) x 2 rows: 38mm belt, 4mm thick.
belt_clip(kanix_grid_4x2,
          belt_width      = 38,
          belt_thickness  = 4,
          plate_thickness = 4);
