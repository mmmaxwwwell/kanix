// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
// Free for personal use. Commercial use requires a separate license.
//
// Render fixture: clicker holder for the 2x2 Kanix grid.

include <lib/presets.scad>
use <lib/clicker-holder.scad>

$fn = 64;

clicker_holder(kanix_grid_2x2, plate_t = 8, arc_y_offset = 2);
