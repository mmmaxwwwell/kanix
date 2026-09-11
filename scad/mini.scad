$fn=64;
overall_diam=67;
frontback_main_offset = 20;
back_border_radius = 5.5;
back_offset_depth = 2.5;
back_offset_diameter = 42.5;
front_border_radius = 5.5;
front_offset_depth = 2.5;
front_offset_diameter = 35;

button_diam = 15.5;


back_main_ring_od = overall_diam - back_border_radius;

module rounded_disc2(outer_diam, border_radius){
    minkowski(){
        cylinder(h = 0.0000001, d = outer_diam - border_radius , center = true);
        sphere( d = border_radius);
    }
}

module rounded_disc(outer_diam, border_radius){
        cylinder(h = 0.0000001, d = outer_diam - border_radius , center = true);
}
    minkowski(){

        hull(){
            translate([0,0,frontback_main_offset/2 + front_offset_depth])
            rounded_disc(outer_diam = front_offset_diameter, border_radius = front_border_radius);
            
            translate([0,0,frontback_main_offset/2])
            rounded_disc(outer_diam = overall_diam, border_radius = front_border_radius);

            translate([0,0,-frontback_main_offset/2])
            rounded_disc(outer_diam = overall_diam, border_radius = back_border_radius);
            
            translate([0,0,-frontback_main_offset/2 - back_offset_depth])
            rounded_disc(outer_diam = back_offset_diameter, border_radius = back_border_radius);
        }
        sphere( d = back_border_radius);
}