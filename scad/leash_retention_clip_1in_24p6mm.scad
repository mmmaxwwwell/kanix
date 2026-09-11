// Copyright (c) 2026 mmmaxwwwell
// Licensed under CC BY-NC-ND 4.0, https://creativecommons.org/licenses/by-nc-nd/4.0/
//
// Squeeze-to-release retention clip for 1" (26.2mm) BioThane leash.
//
// Hex compliant mechanism with STADIUM-ARC ends. The strap's cross-section
// is a stadium (23.6mm flat span between two 2.6mm-diameter rounded edges),
// so the cavity's L/R ends are arcs that follow the strap's rounded edges
// with a small radial preload — the only shape a rigid strap can thread
// axially through. The central body of the cavity keeps the original hex
// geometry (flat top and bottom joined to the arcs by sloped walls), so the
// pinch-to-release mechanism still works: pinching the top/bottom flats
// bends the sloped walls toward horizontal, pushes the arcs outward, and
// releases the strap.
//
// Why not a sharp L/R vertex? A vertex at (±W/2, 0) is a single point, but
// the strap has non-zero thickness at every x inside its rounded end (from
// ±11.8 out to ±13.1). A rigid strap physically cannot thread past a point
// that sits inside its cross-section — the end arc is the fix.
//
// Frame (print orientation — cavity opens along +Z, sits flat on the bed):
//   +X — across the strap (26.2mm; long axis of the cavity)
//   +Y — through the strap (2.6mm; short axis; pinch axis)
//   +Z — along the strap (thread direction; extrusion axis)
//
// =========================================================================
// Cavity geometry — the end arc
// =========================================================================
//
// The strap's outline is a stadium: a flat body of width `strap_flat_width`
// (= strap_width − 2·strap_end_radius) capped by two half-circles of radius
// `strap_end_radius` (= strap_thickness/2) centered at (±strap_hf, 0).
//
// The cavity's right end-arc is defined by two constraints:
//   1. It passes through the strap's flat/rounded transition (strap_hf,
//      strap_end_radius) = (11.8, 1.3). This is where the arc meets the
//      sloped hex wall. Matching the strap's own transition point means the
//      sloped wall (which stays above y = strap_end_radius) never dips into
//      the strap's flat region — a rigid strap threads axially without wall
//      interference.
//   2. It passes through the preloaded rightmost point (arc_rightmost, 0)
//      where arc_rightmost = strap_hw − preload_x, so the tip of the arc
//      sits `preload_x` inside the strap's outer edge — the grip point.
//
// Two constraints solve center (arc_cx, 0) and radius arc_r:
//   arc_r  = arc_rightmost − arc_cx        [passes through (arc_rightmost, 0)]
//   (strap_hf − arc_cx)² + strap_end_radius² = arc_r²   [passes through transition]
//   ⇒ arc_cx = (arc_rightmost² − strap_hf² − strap_end_radius²)
//              / (2·(arc_rightmost − strap_hf))
//
// The cavity arc is INSIDE the strap's arc between the two transition
// points (preload contact, max preload_x radial at the rightmost, tapering
// to zero at the transitions) and coincident with it at the transitions.
//
// =========================================================================
// Mechanism math — required diagonal length for rigid release
// =========================================================================
//
// Rigid-link model. The sloped wall from top corner (a, b) = (flat_len/2,
// H/2) to the arc transition (c, d) = (strap_hf, strap_end_radius) is a
// rigid rod. If the top flat drops uniformly by Δh (top corner moves to
// (a, b − Δh)) and the arc — rigidly attached to the transition — moves
// outward by Δc (transition moves to (c + Δc, d)), length preservation
// (c + Δc − a)² + (d − b + Δh)² = (c − a)² + (d − b)²  gives, to first
// order in Δh, Δc:
//
//     Δc ≈ (b − d) / (c − a) · Δh
//
// Substituting b − d = H/2 − strap_end_radius = slack/2  (since H =
// strap_thickness + slack) and c − a = strap_hf − flat_len/2 = taper:
//
//     Δc/Δh = (slack/2) / taper                        ← release ratio
//
// Release constraint. The cavity widens by 2·Δc (both sides move out) while
// the top-to-bottom flat gap closes by 2·Δh. We need the cavity to widen by
// at least `preload` before the flats crush the strap (Δheight = 2·Δh ≤
// slack):
//
//     2·Δc ≥ preload   with   2·Δh ≤ slack
//     ⇒  Δc/Δh ≥ preload / slack
//     ⇒  (slack/2) / taper ≥ preload / slack
//     ⇒  taper ≤ slack² / (2 · preload)               ← rigid design ceiling
//     ⇒  flat_len ≥ 2·strap_hf − slack² / preload
//
// This ceiling is much tighter than the old point-vertex design because the
// diagonal's vertical extent is only slack/2 (transition sits at y =
// strap_end_radius, not y = 0). Hitting the ceiling means an almost-
// rectangular hex with a sub-millimetre sloped wall — stiff to pinch, high
// force for release. So the design lives WELL BELOW the ceiling on purpose:
// short central flat, long thin sloped walls that BEND under pinch. The
// rigid ratio underestimates release because the walls don't rotate as
// rigid rods; they flex, and the arcs (also thin walls) flex outward with
// them. That's why `inner_flat_len` is a manual knob, not derived — you
// pick where on the stiffness/travel curve you want to sit.
//
// Rule of thumb:
//   - `inner_flat_len` << 22.77mm  → compliant regime (soft pinch, long
//     walls do the work by bending). This is the intended regime.
//   - `inner_flat_len` ≈ 22.77mm   → rigid regime (stiff pinch, short walls
//     rotate; release works even for a hypothetical rigid material).
//   - `inner_flat_len` >  2·strap_hf = 23.6mm → invalid (flat wider than
//     the strap; sloped walls would have to run inward from the flat, no).
//
// Knobs to tune after printing one:
//   - grip too weak:  raise cavity_preload
//   - pinch too stiff: lower wall, or shorten inner_flat_len (longer diag)
//   - pinch too soft (won't grip after release): lengthen inner_flat_len
//   - crushes strap before releasing: raise cavity_vert_slack

$fn = 96;

// ===== BioThane spec =====
// Stadium cross-section: 23.6mm flat span + two 2.6mm-diameter rounded edges
// → 26.2mm outer width, 2.6mm thickness.
strap_width      = 24.5;
strap_thickness  = 2.75;
strap_end_radius = strap_thickness / 2;                    // 1.3
strap_flat_width = strap_width - 2 * strap_end_radius;     // 23.6
strap_hw         = strap_width / 2;                        // 13.1
strap_hf         = strap_flat_width / 2;                   // 11.8

// ===== Inner cavity =====
cavity_preload    = 0;    // diametric shrink at the rightmost cavity point
cavity_vert_slack = 8;    // top/bottom flat clearance above strap_thickness

// Short central flat + long sloped walls: this puts the design in the
// COMPLIANT-BEAM regime (see math below). The long thin diagonals flex under
// pinch, moving the end arcs outward far more than pure rigid rotation would
// predict. The rigid-release ceiling for this slack/preload is
// inner_flat_len ≥ 22.77mm — a nearly rectangular hex; we sit well below it
// on purpose so pinching is soft and the walls do the work by bending.
inner_flat_len    = 5;

preload_x         = cavity_preload / 2;                    // 0.15
arc_rightmost     = strap_hw - preload_x;                  // 12.95
inner_H           = strap_thickness + cavity_vert_slack;   // 3.1

// Sloped-wall geometry (derived from inner_flat_len for reporting only).
taper             = strap_hf - inner_flat_len / 2;         // 4.8 mm horizontal
// vertical extent = cavity_vert_slack/2 = 0.25 mm
// wall angle from horizontal = atan(0.25 / 4.8) ≈ 3°

// End-arc solved from the two constraints above.
arc_cx = (pow(arc_rightmost, 2) - pow(strap_hf, 2) - pow(strap_end_radius, 2))
       / (2 * (arc_rightmost - strap_hf));                 // 11.640
arc_r  = arc_rightmost - arc_cx;                           //  1.310

// Angle (from arc center) to the upper transition point — the arc spans
// (−transition_angle .. +transition_angle) through 0 on the right side.
transition_angle = atan2(strap_end_radius, strap_hf - arc_cx);   // ≈ 83°

// ===== Outer shell =====
// Uniform wall via Minkowski offset around the inner cavity.
wall = 2;

// ===== Extrusion =====
clip_length = 14;

// ===== Modules =====

// Sample an arc from a_start to a_end (degrees, inclusive) at n+1 points.
function arc_pts(cx, r, a_start, a_end, n) =
    [for (i = [0 : n])
        let (a = a_start + (a_end - a_start) * i / n)
        [cx + r * cos(a), r * sin(a)]];

module cavity_polygon(flat_len, H, arc_cx, arc_r, a_t, n_arc = 24) {
    // Right arc: −a_t (bottom-right transition) → 0 (rightmost) → +a_t
    // (top-right transition). Left arc: mirror (180−a_t → 180 → 180+a_t).
    r_arc = arc_pts( arc_cx, arc_r, -a_t,       +a_t,       n_arc);
    l_arc = arc_pts(-arc_cx, arc_r,  180 - a_t,  180 + a_t,  n_arc);

    // Traversed counterclockwise. Sloped walls are the implicit line segments
    // between the flat corners and the arc endpoints.
    polygon(concat(
        [[ flat_len/2,  H/2 ], [-flat_len/2,  H/2 ]],   // top flat: TR → TL
        l_arc,                                            // TL wall + L arc + BL wall (starts)
        [[-flat_len/2, -H/2 ], [ flat_len/2, -H/2 ]],   // bottom flat: BL → BR
        r_arc                                             // BR wall + R arc + TR wall (closes)
    ));
}

module cross_section() {
    difference() {
        offset(r = wall)
            cavity_polygon(inner_flat_len, inner_H, arc_cx, arc_r, transition_angle);
        cavity_polygon(inner_flat_len, inner_H, arc_cx, arc_r, transition_angle);
    }
}

module retention_clip() {
    // Printed with the strap channel running along +Z; cross-section lies
    // flat on the bed. Layer lines wrap around the loop.
    linear_extrude(height = clip_length)
        cross_section();
}

retention_clip();
