// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
// Free for personal use. Commercial use requires a separate license.

use <hinge.scad>
use <hinge2.scad>
include <common.scad>
include <presets.scad>
include <anchors.scad>

// Returns BOSL2 named anchors for the bolt grid of a kanix plate.
// Positions are in the plate's local frame: XY centered, Z=0 on the bolt face.
// Orient is UP (+Z, away from belt) per the HoleSpec convention.
function kanix_plate_anchors(hole_cols, hole_rows) =
    let(
        _co = (hole_cols - 1) / 2,
        _ro = (hole_rows - 1) / 2
    )
    [for (c = [0 : hole_cols - 1])
        for (r = [0 : hole_rows - 1])
            named_anchor(
                str("bolt_", c + 1, "_", r + 1),
                [(c - _co) * kanix_hole_spacing, (r - _ro) * kanix_hole_spacing, 0]
            )
    ];

// Preset-driven entry point. Plates in scad/plates/ call this.
// Supports all grid × belt combinations (square and rectangular).
module kanix_plate_from_presets(grid, belt, view = "open", middle_clip_male_shrink = 0,
                                latch_bump_d = undef, latch_bump_extent = undef, latch_bump_spacing = undef,
                                middle_clip_latch_chamfer = 0.8, middle_clip_latch_bump = 0.3,
                                middle_clip_latch_bump_taper = 1, middle_clip_latch_dish = 0.9) {
    // plate_w is derived from the bolt grid (kanix_grid_plate_w in common.scad).
    // plate_h is the belt height. Both are owned by the plate module here, not
    // duplicated on the grid preset side, so changes only happen in one place.
    kanix_plate(
        belt_height     = preset_get(belt, "belt_height"),
        belt_thickness  = preset_get(belt, "belt_thickness"),
        plate_w         = kanix_grid_plate_w(preset_get(grid, "hole_cols")),
        plate_h         = preset_get(belt, "belt_height"),
        plate_thickness = preset_get(belt, "plate_thickness"),
        hole_cols       = preset_get(grid, "hole_cols"),
        hole_rows       = preset_get(grid, "hole_rows"),
        view            = view,
        middle_clip_male_shrink = middle_clip_male_shrink,
        latch_bump_d       = latch_bump_d,
        latch_bump_extent  = latch_bump_extent,
        latch_bump_spacing = latch_bump_spacing,
        middle_clip_latch_chamfer    = middle_clip_latch_chamfer,
        middle_clip_latch_bump       = middle_clip_latch_bump,
        middle_clip_latch_bump_taper = middle_clip_latch_bump_taper,
        middle_clip_latch_dish       = middle_clip_latch_dish
    );
}

module kanix_plate(
    belt_height = 51,        // mm (2" duty belt)
    belt_thickness = 6.5,    // mm
    plate_w = 52,            // mm, X dimension (across the belt)
    plate_h = 52,            // mm, Y dimension (along the belt)
    plate_thickness = 5,     // mm
    bolt_hole_d = 5.5,       // M5 clearance hole
    counterbore_d = 11.5,    // Counterbore for M5 bolt heads
    hole_cols = 3,           // Number of bolt-hole columns
    hole_rows = 3,           // Number of bolt-hole rows
    main_hinge_segments = undef,         // undef = auto-size to match 3x3 52mm width
    latch_hinge_segments = undef,        // undef = auto-size to match 3x3 52mm width
    middle_clip_hinge_segments = undef,  // undef = auto-size to match 3x3 52mm width
    latch_bump_d = undef,        // Snap-fit bump/recess sphere diameter (mm). undef = auto-size to belt_thickness.
    latch_bump_extent = undef,   // How far the bump tip extends past the mating face (mm). undef = auto (45% of diameter).
    latch_bump_spacing = undef,  // Center-to-center distance between the two hulled spheres (mm, along Y). undef = auto (fill the block).
    middle_clip_latch_chamfer = 0.8,    // 45-degree chamfer on every rim of the middle-clip latch arms and the pockets they seat in (mm). 0 = the old sharp edges.
    middle_clip_latch_bump = 0.3,       // How far each arm's outward face bulges past its pocket wall (mm). 0 = no retention detent.
    middle_clip_latch_bump_taper = 1,   // Z height the bulge ramps in over at each face (mm) -- the cam that lets it snap in instead of jamming on a square shoulder.
    middle_clip_latch_dish = 0.9,       // Depth of the finger scoop ground into the -Y end face of each latch arm (mm). 0 = flat.
    view = "open",           // "open" (flat, as printed), "closed" (folded), or "closed_no_end" (folded with the latch-ear end section left off, so the joint inside is visible)
    middle_clip_male_shrink = 0  // Diameter reduction (mm) applied to the male middle-clip protrusion on the front plate. The mating pocket in the middle-clip section stays the same size, so this opens up the fit by this amount for print tolerance.
) {
    counterbore_depth = 2.4;

    hinge_od = belt_thickness;
    hinge_gap = 0.3;

    top_block_length = hinge_od/2 - hinge_gap/2;
    top_block_height = plate_thickness + belt_thickness / 2;
    top_block_offset = plate_h / 2 + top_block_length / 2;

    bottom_block_length = 10;
    bottom_block_offset = plate_h / 2 + bottom_block_length / 2;

    module_offset = plate_h/2 + top_block_length + hinge_gap/2;

    side_locking_tab_depth = 5;

    // Snap-fit latch bump, auto-sized so the engagement is as deep as the
    // latch block allows. The block is
    // side_locking_tab_depth x bottom_block_length x belt_thickness, and the
    // sphere spans its full diameter in Z, so cap the diameter at 70% of
    // belt_thickness -> >= 0.79mm of wall above and below on the thinnest belt
    // (5.3mm), and clamp at 4.5 so the 12mm belt doesn't grow a boulder.
    // extent = 45% of the diameter is just shy of a hemisphere: the deepest
    // engagement whose cap still cams the latch arm open on close.
    // spacing leaves 1mm of block at each Y end of the hulled pair.
    _latch_bump_d       = is_undef(latch_bump_d)       ? min(4.5, belt_thickness * 0.7)              : latch_bump_d;
    _latch_bump_extent  = is_undef(latch_bump_extent)  ? _latch_bump_d * 0.45                        : latch_bump_extent;
    _latch_bump_spacing = is_undef(latch_bump_spacing) ? max(0, bottom_block_length - _latch_bump_d - 2) : latch_bump_spacing;
    locking_tab_width = plate_w - side_locking_tab_depth*4 - hinge_gap * 2;

    // Auto-size hinge segments so every plate's segment width stays close to
    // the 3x3 52mm reference. Two distinct targets:
    //   - main hinge (front↔back belt hinge) spans plate_w → 52/7 ≈ 7.4286
    //   - latch + middle-clip hinges span locking_tab_width → 31.4/7 ≈ 4.4857
    // Minimum 3 segments so the hinge still functions on small plates.
    main_segment_target  = 52 / 7;            // ≈ 7.4286 mm
    latch_segment_target = (52 - 5*4 - 0.3*2) / 7;  // = 31.4 / 7 ≈ 4.4857 mm
    // Round to nearest, force odd (hinges must alternate inner/outer and end
    // on the same side they start), min 3.
    function _to_odd(n) = (n % 2 == 0) ? n + 1 : n;
    auto_main_segments  = max(3, _to_odd(round(plate_w / main_segment_target)));
    auto_latch_segments = max(3, _to_odd(round(locking_tab_width / latch_segment_target)));
    _main_hinge_segments        = is_undef(main_hinge_segments)        ? auto_main_segments  : main_hinge_segments;
    _latch_hinge_segments       = is_undef(latch_hinge_segments)       ? auto_latch_segments : latch_hinge_segments;
    _middle_clip_hinge_segments = is_undef(middle_clip_hinge_segments) ? auto_latch_segments : middle_clip_hinge_segments;

    // Centre tab: the block standing on the plate's top edge that carries the
    // male middle-clip protrusion, and the fillet running back off it.
    center_tab_w = locking_tab_width - side_locking_tab_depth * 2 - hinge_gap * 3;

    middle_clip_interface_depth = 4;
    middle_clip_interface_diameter = plate_thickness * 0.75;
    middle_clip_length = belt_thickness;

    fillet_d = 5;

    // Middle-clip latch arm geometry, shared by the arm itself
    // (middle_clip_latch_feature, on the end section), the pocket it drops into
    // (front_cutout_feature, in the front plate) and the retention detent
    // between them (latch_arm_retention). The arm is the pocket shrunk by
    // hinge_gap, so one set of numbers drives all three.
    latch_arm_head_d   = side_locking_tab_depth * 1.5;
    latch_arm_neck_d   = side_locking_tab_depth * 1.5 - 2;
    latch_arm_outer_dx = side_locking_tab_depth * 2.5/3;
    latch_arm_inner_dx = 2;   // inner hull column; the narrow channel sits at half this
    // Inboard edge of the slot. Pocket and narrow channel land on the same
    // number, which is what lets the neck run on through the bottom block.
    latch_arm_slot_inner_x = plate_w/2 - side_locking_tab_depth*0.75 - side_locking_tab_depth*2
                             + latch_arm_inner_dx - latch_arm_head_d/2;
    latch_arm_head_dys = [plate_h/2 - side_locking_tab_depth * 0.75 - 5,
                          plate_h/2 - side_locking_tab_depth * 0.75];
    // Y the end section travels when it folds shut -- see the closed-view
    // placement of middle_clip_end_section. Maps the arm's frame to the front
    // plate's and back.
    latch_arm_fold_dy  = plate_h/2 + bottom_block_length - plate_thickness/2;

    module plate_body() {
        translate([0, 0, plate_thickness/2])
        cube([plate_w, plate_h + 1, plate_thickness], center = true);
    }

    module bolt_hole() {
        cylinder(h = plate_thickness + 1, d = bolt_hole_d, center = false, $fn = 32);
        translate([0, 0, plate_thickness - counterbore_depth])
            cylinder(h = counterbore_depth + 1, d = counterbore_d, center = false, $fn = 48);
    }

    module mounting_plate() {
        difference() {
            plate_body();

            for (col = [0 : hole_cols - 1])
                for (row = [0 : hole_rows - 1])
                    translate([
                        (col - (hole_cols - 1) / 2) * kanix_hole_spacing,
                        (row - (hole_rows - 1) / 2) * kanix_hole_spacing,
                        -0.5
                    ])
                    bolt_hole();
        }
    }

    module latch_hinge_base_void(){
        translate([0,plate_h/2 + bottom_block_length - plate_thickness/2,plate_thickness/2])
        cube([locking_tab_width,plate_thickness,plate_thickness], center = true);
    }

    module latch_hinge_base(inner, angle = 0,cutout=false){
        translate([0,plate_h/2 + bottom_block_length - plate_thickness/2,plate_thickness/2])
        rotate([0,90,0])
        rotate([0,0,angle])
        hinge(
            gap = hinge_gap,
            length = locking_tab_width,
            outer_diam = plate_thickness,
            segments = _latch_hinge_segments,
            inner = inner,
            cutout = cutout
        );
    }

    module main_hinge_transform(){
        translate([0,-top_block_length/2,top_block_height/2])
        rotate([0, 90, 0])
        children();
    }

    module main_hinge(inner){
        main_hinge_transform()
        hinge(
            gap = hinge_gap,
            length = plate_w,
            outer_diam = hinge_od,
            segments = _main_hinge_segments,
            inner = inner
        );
    }

    module our_hinge_cutout(inner){
        main_hinge_transform()
        hinge(
            gap = hinge_gap,
            length = plate_w,
            outer_diam = hinge_od,
            segments = _main_hinge_segments,
            inner = inner,
            cutout = true
        );
    }

    module mounting_block(){
        rotate([0, -90, 0])
        translate([0, top_block_length/2, -top_block_height/2])
        cube([plate_w, top_block_length, top_block_height], center = true);
    }

    // A cylinder with a 45-degree chamfer of `c` on both rims. Still convex,
    // so dropping it into an existing hull() chamfers the hull too. c = 0 is a
    // plain cylinder.
    module chamfered_cyl(d, h, c){
        hull(){
            cylinder(d = d,       h = h - 2*c, center = true, $fn = 32);
            cylinder(d = d - 2*c, h = h,       center = true, $fn = 32);
        }
    }

    // A box with a 45-degree chamfer of `c` around its top and bottom faces.
    module chamfered_cube(size, c){
        hull(){
            cube([size[0],       size[1],       size[2] - 2*c], center = true);
            cube([size[0] - 2*c, size[1] - 2*c, size[2]],       center = true);
        }
    }

    // Cut tool for a slot whose cross-section is the hull of circles of
    // diameter `d` at `pts`, through a plate `t` thick, leaving a 45-degree
    // chamfer `c` on both rims. A cut can't be chamfered by shrinking it at the
    // faces the way a solid can -- it has to flare out instead, and a shape with
    // a waist isn't convex, so this is three hulls stacked rather than one.
    // The flares only exist for c > 0, so c = 0 is the plain through-cut.
    module chamfered_slot_cut(pts, d, t, c){
        module _hull_at(z, h, d1, d2)
            translate([0, 0, z])
            hull() for (p = pts) translate([p[0], p[1], 0])
                cylinder(d1 = d1, d2 = d2, h = h, $fn = 32);

        _hull_at(-(t + 2)/2, t + 2, d, d);
        if (c > 0)
            for (m = [0, 1]) mirror([0, 0, m]){
                _hull_at(t/2 - c, c, d,       d + 2*c);
                _hull_at(t/2,     c, d + 2*c, d + 2*c);
            }
    }

    module right_angle_fillet(diameter, length){
        translate([0,diameter/2,diameter/2])
        difference() {
            cube([length, diameter, diameter], center = true);
            rotate([0,90,0])
            cylinder(d = diameter, h = length, center = true, $fn=32);

            translate([0,diameter/2,0])
            cube([length, diameter, diameter], center = true);

            translate([0,0,diameter/2])
            cube([length, diameter, diameter], center = true);

        }
    }

    module top_block(inner = false){
        translate([0, -top_block_offset, top_block_height / 2]){
            difference() {
                union() {
                    translate([0, top_block_length/2, plate_thickness - top_block_height/2])
                    right_angle_fillet(diameter = fillet_d, length = plate_w);
                    difference() {
                        main_hinge_transform()
                        mounting_block();
                        our_hinge_cutout(inner);
                    }
                    main_hinge(inner);
                }
                translate([0,-top_block_length/2,-top_block_height/2])
                rotate([0,0,90])
                rotate([0,90,0])
                front_edge_fillet_feature();
                // // Cut screw hole insets through fillet material on the back plate
                if (inner)
                    for (col = [0 : hole_cols - 1])
                        for (row = [0 : hole_rows - 1])
                            translate([
                                (col - (hole_cols - 1) / 2) * kanix_hole_spacing,
                                (row - (hole_rows - 1) / 2) * kanix_hole_spacing + top_block_offset,
                                -top_block_height / 2 - 0.5
                            ]) {
                                bolt_hole();
                                // Extend counterbore through fillet
                                translate([0, 0, plate_thickness - counterbore_depth])
                                    cylinder(h = fillet_d + counterbore_depth + 1, d = counterbore_d, $fn = 48);
                            }
            }


        }
    }


    module bottom_block(){
        translate([0, bottom_block_offset, plate_thickness/2 ]){
            cube([plate_w, bottom_block_length, plate_thickness ], center = true);
        }

    }

    module front_cutout_feature(chamfer){
        // Front cutout / middle-clip latch geometry is sized off the 3x3 52mm
        // plate and does NOT scale with plate_h — the latch's travel and the
        // protrusion's shape are mechanical constants. Anchor the feature so
        // its top end stays pinned to plate_h/2 regardless of plate_h.
        ref_h = 52;
        head_y = ref_h/2 - side_locking_tab_depth * 0.75;
        translate([plate_w/2 - side_locking_tab_depth*0.75 -side_locking_tab_depth * 2,-(ref_h - plate_h)/2,plate_thickness/2]){
            // Narrow channel the arm's neck rides up through the bottom block.
            chamfered_slot_cut([[latch_arm_inner_dx/2, 0], [latch_arm_inner_dx/2, ref_h]],
                               latch_arm_neck_d, plate_thickness, chamfer);

            // Wide pocket the arm's head seats in.
            chamfered_slot_cut([[latch_arm_outer_dx, 0], [latch_arm_outer_dx, head_y],
                                [latch_arm_inner_dx, 0], [latch_arm_inner_dx, head_y]],
                               latch_arm_head_d, plate_thickness, chamfer);
        }
    }

    // Everything standing on the front plate that the slots run right up to:
    // the bottom-block pads the tx/rx latch blocks sit on, and the centre tab
    // with its back fillet. The slot chamfers are kept out of these volumes --
    // flaring into them undercuts the block above.
    module chamfer_keepout(){
        // tx/rx latch-block pads
        for (m = [0, 1]) mirror([m, 0, 0])
            translate([plate_w/2 - side_locking_tab_depth,
                       plate_h/2 + bottom_block_length/2,
                       plate_thickness/2])
            cube([side_locking_tab_depth * 2, bottom_block_length, plate_thickness * 4],
                 center = true);

        // centre tab: the box's own footprint, nothing more. The fillet running
        // back off its -Y face tapers to nothing, so the slot chamfer is free to
        // run under that, and so is the 0.3mm of land between the box's side and
        // the slot -- it's only the box's vertical faces that can't be undercut.
        translate([0, plate_h/2, plate_thickness/2])
        cube([center_tab_w, middle_clip_interface_depth/2, plate_thickness * 4],
             center = true);
    }

    module front_cutout(){
        // Bores, full length and square.
        front_cutout_feature(0);
        mirror([1,0,0])
        front_cutout_feature(0);

        // Chamfers, everywhere except under something standing on the plate.
        difference(){
            union(){
                front_cutout_feature(middle_clip_latch_chamfer);
                mirror([1,0,0])
                front_cutout_feature(middle_clip_latch_chamfer);
            }
            chamfer_keepout();
        }
    }

    module middle_clip_latch_feature(){
        translate([
            plate_w/2 - side_locking_tab_depth*0.75 -side_locking_tab_depth * 2,
            -plate_h/2 - bottom_block_length + 2.5 ,
            plate_thickness/2]
        ){
            // Neck — rides the narrow channel.
            translate([latch_arm_inner_dx/2, plate_h/2 - plate_thickness/2, 0])
            chamfered_cube([latch_arm_neck_d - hinge_gap * 2, bottom_block_length, plate_thickness],
                           middle_clip_latch_chamfer);

            // Head — seats in the wide pocket. Two columns: the outer one rides
            // the pocket's outward wall and carries the retention bulge, the
            // inner one rides the inward wall.
            hull()
                for (x = [latch_arm_outer_dx - hinge_gap, latch_arm_inner_dx + hinge_gap],
                     y = latch_arm_head_dys)
                    translate([x, y - hinge_gap, 0])
                    chamfered_cyl(latch_arm_head_d, plate_thickness, middle_clip_latch_chamfer);
        }
    }

    // Retention bulge on the outward face of each latch arm, and the relief it
    // snaps into in the pocket wall. Both come out of this one capsule so the
    // detent can't drift: it's the POCKET's outer column pushed
    // middle_clip_latch_bump further out, which is hinge_gap (the fit
    // clearance) + the bump past the arm's own face. Barrelled in Z by
    // middle_clip_latch_bump_taper so it cams past the wall on the way in
    // instead of jamming on a square shoulder.
    //
    // Written in the FRONT PLATE's frame — which is the arm's own frame once
    // folded closed, since middle_clip_end_section seats at exactly
    // latch_arm_fold_dy. The end section reaches it by backing that off.
    //
    // Retention comes from the PAIR: shifting both arms sideways gives one the
    // clearance it takes from the other, so the total interference to overcome
    // is 2 x middle_clip_latch_bump no matter how the section sits in its slots.
    module latch_arm_retention(extra_d = 0){
        x = plate_w/2 - side_locking_tab_depth*0.75 - side_locking_tab_depth * 2
            + latch_arm_outer_dx + middle_clip_latch_bump;
        hull()
            for (y = latch_arm_head_dys)
                translate([x, y - hinge_gap, plate_thickness/2])
                chamfered_cyl(latch_arm_head_d + extra_d, plate_thickness,
                              middle_clip_latch_bump_taper);
    }

    // Finger scoop across the -Y end face of each latch arm -- the free end,
    // the one with 17mm of open pocket below it once the clip is shut, so it's
    // the only face a fingertip can actually reach. (The +Y end butts into the
    // pocket's end wall with 0.3mm to spare.) A groove there, not a dish in the
    // printed-top face.
    //
    // The radius is derived rather than tuned: sinking a cylinder of radius R to
    // `depth` below a face opens a slot of half-height sqrt(2*R*d - d*d), so
    // asking for a depth AND an opening pins R exactly. The opening is the flat
    // band between the face's two chamfers, so the scoop runs the full usable
    // height without eating into them.
    module latch_arm_dish(){
        half_open = plate_thickness/2 - middle_clip_latch_chamfer;
        R         = (half_open*half_open + middle_clip_latch_dish*middle_clip_latch_dish)
                    / (2 * middle_clip_latch_dish);
        y_face    = latch_arm_head_dys[0] - hinge_gap - latch_arm_head_d/2;
        translate([
            plate_w/2 - side_locking_tab_depth*0.75 -side_locking_tab_depth * 2,
            -plate_h/2 - bottom_block_length + 2.5 ,
            plate_thickness/2]
        )
        translate([(latch_arm_outer_dx + latch_arm_inner_dx)/2,
                   y_face + middle_clip_latch_dish - R,
                   0])
        rotate([0, 90, 0])
        cylinder(r = R, h = latch_arm_head_d * 2, center = true, $fn = 64);
    }

    module middle_clip_latch(){
        difference(){
            union(){
                middle_clip_latch_feature();
                mirror([1,0,0])
                middle_clip_latch_feature();

                if (middle_clip_latch_bump > 0)
                    translate([0, -latch_arm_fold_dy, 0]){
                        latch_arm_retention();
                        mirror([1,0,0]) latch_arm_retention();
                    }
            }
            // After the bulge, not before -- the bulge capsule runs out to
            // this very face, so cutting first would leave it filled back in.
            if (middle_clip_latch_dish > 0){
                latch_arm_dish();
                mirror([1,0,0]) latch_arm_dish();
            }
        }
    }


    // Hulled twin-sphere snap-fit shape. Spheres separated by _latch_bump_spacing along Y.
    module latch_bump_shape(){
        hull(){
            translate([0, -_latch_bump_spacing/2, 0]) sphere(d = _latch_bump_d, $fn = 32);
            translate([0,  _latch_bump_spacing/2, 0]) sphere(d = _latch_bump_d, $fn = 32);
        }
    }

    module latch_block_rx(){
        translate([plate_w/2 - side_locking_tab_depth/2,plate_h/2 + bottom_block_length/2,plate_thickness+belt_thickness/2]){
            difference(){
                cube([side_locking_tab_depth, bottom_block_length, belt_thickness], center = true);
                // Recess: sphere-cap depth = _latch_bump_extent from the -X (mating) face.
                translate([-side_locking_tab_depth/2 + _latch_bump_extent - _latch_bump_d/2, 0, 0])
                latch_bump_shape();
            }
        }
    }

    module latch_block_tx(){
        translate([plate_w/2 - side_locking_tab_depth*1.5,plate_h/2 + bottom_block_length/2,plate_thickness+belt_thickness/2]){
            cube([side_locking_tab_depth, bottom_block_length, belt_thickness], center = true);
            // Bump: sphere-cap protrudes _latch_bump_extent past the +X (mating) face.
            translate([side_locking_tab_depth/2 + _latch_bump_extent - _latch_bump_d/2, 0, 0])
            latch_bump_shape();
        }
    }

    module front_edge_fillet_feature(){
        // Length spans the longer plate edge so the rotated feature covers both
        // axes when reused on top/bottom and sides — overshoot is trimmed by
        // the surrounding plate body.
        rotate([0, 0, 90])
        right_angle_fillet(diameter = 5, length = max(plate_w, plate_h)*2);
    }

    module front_edge_fillet(){
        translate([plate_w/2,0,0])
        front_edge_fillet_feature();
        mirror([1,0,0])
        translate([plate_w/2,0,0])
        front_edge_fillet_feature();
        translate([0,plate_h/2 + bottom_block_length,0])
        rotate([0,0,90])
        front_edge_fillet_feature();
    }

    module middle_clip_protrustion(shrink = 0){
        sphere_offset = center_tab_w - middle_clip_interface_diameter;
        hull(){
            translate([0,0,-sphere_offset/2])
            sphere(d = middle_clip_interface_diameter - shrink, $fn=6);
            translate([0,0,sphere_offset/2])
            sphere(d = middle_clip_interface_diameter - shrink, $fn=6);
        }
    }

    module middle_clip_bottom_block_protrustion_cutout()
    {
        translate([0,plate_h/2 + bottom_block_length/2,plate_thickness/2])
        cube([plate_w - side_locking_tab_depth*4,bottom_block_length + middle_clip_interface_depth*2,plate_thickness],center=true);
    }

    module middle_clip_bottom_block_hinge_cutout(){
        translate([0,plate_h/2 + bottom_block_length/2 + plate_thickness/2,plate_thickness/2]){
            cube([plate_w - side_locking_tab_depth * 4, plate_thickness + hinge_gap * 2, plate_thickness],center=true);
        }
    }

    module middle_clip_front_hinge_front_translate(){
        translate([0,plate_h/2 + bottom_block_length - plate_thickness/2,plate_thickness/2])
        rotate([0,90,0])
        children();
    }

    module middle_clip_front_hinge(inner = true, cutout = false){
        hinge2(
            gap = hinge_gap,
            length = locking_tab_width + hinge_gap * 2,
            outer_diam = plate_thickness,
            segments = _middle_clip_hinge_segments,
            inner = inner,
            cutout = cutout
        );
    }

    module middle_clip_center_hinge(inner = true, cutout = false){
        hinge2(
            gap = hinge_gap,
            length = locking_tab_width,
            outer_diam = plate_thickness,
            segments = _middle_clip_hinge_segments,
            inner = inner,
            cutout = cutout
        );
    }

    module middle_clip_middle_section(){
        difference(){
            union(){
                //inner hinge
                translate([0,plate_thickness/2,plate_thickness/2]){
                    rotate([0,90,0])
                    middle_clip_front_hinge(inner = false);
                }

                //outer hinge
                translate([0,- middle_clip_length - plate_thickness/2,plate_thickness/2]){
                    rotate([0,90,180])
                    middle_clip_center_hinge(inner = false);
                }

                //plate
                translate([0,- middle_clip_length/2,plate_thickness/2]){
                    cube([locking_tab_width ,middle_clip_length - hinge_gap * 2,plate_thickness], center = true);
                }
                translate([0,- middle_clip_length/2,plate_thickness*1.5 - middle_clip_interface_depth/4 - hinge_gap]){
                    intersection(){
                        cube([locking_tab_width ,middle_clip_length - hinge_gap * 2,plate_thickness], center = true);
                        // 45° chamfer on the two top X-end edges (2mm)
                        rotate([90,0,0])
                        linear_extrude(height = middle_clip_length - hinge_gap * 2, center = true)
                        polygon(points = [
                            [-locking_tab_width/2,           -plate_thickness/2],
                            [ locking_tab_width/2,           -plate_thickness/2],
                            [ locking_tab_width/2,            plate_thickness/2 - 2],
                            [ locking_tab_width/2 - 2,        plate_thickness/2],
                            [-locking_tab_width/2 + 2,        plate_thickness/2],
                            [-locking_tab_width/2,            plate_thickness/2 - 2]
                        ]);
                    }
                }
            }
            // Pocket for the front plate's protrusion. Derived from the fold
            // rather than stacked out of local offsets: closed, this section is
            // placed at Y = plate_h/2 + bottom_block_length with its local z
            // running back along -Y, so
            //   z = bottom_block_length - middle_clip_interface_depth/4
            // lands the pocket on exactly the Y the male sits at,
            // plate_h/2 + middle_clip_interface_depth/4. The old expression
            // (plate_thickness*1.5 - .../4 - hinge_gap + plate_thickness/2 - hinge_gap)
            // put it 0.6mm deeper into the wall, which is what jammed the snap.
            translate([0,- middle_clip_length/2, bottom_block_length - middle_clip_interface_depth/4])
            rotate([0,90,0])
            rotate([0,0,90])
            middle_clip_protrustion();
        }
    }


    module middle_clip_end_section(){
        translate([0,0,plate_thickness/2])
        rotate([0,90,0])
        middle_clip_center_hinge(inner = true);

        translate([0,-middle_clip_interface_depth - 0.5, plate_thickness/2])
        cube([locking_tab_width, middle_clip_interface_depth - hinge_gap * 2,plate_thickness], center = true);

        translate([0,0,0])
        middle_clip_latch();
    }

    module front(){
        translate([0,plate_h/2 + middle_clip_interface_depth/4,plate_thickness + belt_thickness/2 ])
        rotate([0,90,0])
        middle_clip_protrustion(shrink = middle_clip_male_shrink);
        translate([0,plate_h/2 ,plate_thickness]){
            rotate([0,0,180])
            translate([0, middle_clip_interface_depth/4 ,0])
            right_angle_fillet(diameter = belt_thickness, length = center_tab_w);
            translate([0,0,belt_thickness/2])
            cube([center_tab_w,middle_clip_interface_depth/2,belt_thickness], center = true);
        }
        difference(){
            union(){
                plate_body();
                top_block();
                difference(){
                    bottom_block();
                    middle_clip_bottom_block_protrustion_cutout();
                }
            }
            front_cutout();
            front_edge_fillet();
            // Relief the arms' retention bulges snap into, opened up by
            // hinge_gap so the pair seats without binding.
            if (middle_clip_latch_bump > 0){
                latch_arm_retention(extra_d = hinge_gap);
                mirror([1,0,0]) latch_arm_retention(extra_d = hinge_gap);
            }
        }
        latch_block_tx();
        mirror([1,0,0])
        latch_block_tx();
    }

    module back(){
        difference(){
            union(){
                mounting_plate();
                top_block(inner = true);
                difference(){
                    bottom_block();
                    middle_clip_bottom_block_hinge_cutout();
                }
            }
            front_edge_fillet();
        }
        latch_block_rx();
        mirror([1,0,0])
        latch_block_rx();

        middle_clip_front_hinge_front_translate()
        middle_clip_front_hinge();
    }

    if(view == "open"){
        translate([0, module_offset ,0])
        front();

        rotate([0,0,180])
        translate([0, module_offset ,0])
        back();

        translate([0,-module_offset - plate_h/2 - bottom_block_length,0])
        middle_clip_middle_section();

        translate([0,-module_offset - plate_h/2 - bottom_block_length - middle_clip_length - plate_thickness/2,0])
        middle_clip_end_section();
    }

    if(view == "closed" || view == "closed_no_end"){
        translate([0,0,plate_thickness*2 + belt_thickness])
        rotate([0,180,0]){
            front();
        }
        back();

        // Fold the middle section about the hinge it shares with the back
        // plate's bottom block. rotate([90,180,0]) sends its local (y,z) to
        // (-z,-y), so seating its hinge axis (plate_thickness/2, plate_thickness/2)
        // on the back plate's (plate_h/2 + bottom_block_length - plate_thickness/2,
        // plate_thickness/2) takes exactly this translate. Derived rather than
        // tuned -- it also puts the outer hinge where middle_clip_end_section
        // below is already placed.
        translate([0, plate_h/2 + bottom_block_length, plate_thickness])
        rotate([90,180,0])
        middle_clip_middle_section();

        // Left off in "closed_no_end" -- it caps the lap joint, so dropping it
        // is what makes the inside visible.
        if(view == "closed")
            translate([0, plate_h/2 + bottom_block_length - plate_thickness/2 ,plate_thickness + belt_thickness])
            middle_clip_end_section();
    }
}

kanix_plate(view = $preview ? "open" : "open");
