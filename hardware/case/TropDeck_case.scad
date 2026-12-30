// TropDeck case for the Pimoroni Pico RGB Keypad Base (with a Pico H plugged in)
// Plain design. Three parts that print together on one plate, no supports:
//   1. base  - angled stand the keypad sits in (it rests on its own rubber feet)
//   2. lid   - flat top with 16 key holes, presses onto the base
//   3. cap   - covers the Pico, presses into the lid (put your sticker here)
//
// MEASURE THESE WHEN THE KEYPAD ARRIVES (from the TOP of the black board):
key_h     = 13;    // MEASURED: keys 15 mm from table - board 2 mm
pico_h    = 17;    // MEASURED (Pico pushed fully in): 18 mm from table, +1 mm margin = 19, - 2 mm board
feet_h    = 0.4;   // MEASURED: board top ~2 mm from table (incl. 1.6 mm board)
key_pitch = 15;    // centre-to-centre distance between two keys
key_size  = 10;    // MEASURED: key 10 mm wide, 5 mm gap -> 15 mm pitch
grid_x0   = 7.5;   // centre of the first key, from the board's LEFT edge
grid_y0   = 7.5;   // centre of the first key, from the board's FRONT edge
pico_x0   = 63;    // Pico opening starts here. MEASURED: keys end ~57.5 mm, Pico starts ~66.5 mm (9 mm gap)

// Style
key_stick_out = 1.5;   // how far the keys stick out above the lid
key_gap       = 1.0;   // free space around each key in its hole (hole = 12 mm)
angle         = 18;    // tilt towards you
front_h       = 4;
corner_r      = 4;

// Board and fit
board_w = 101; board_d = 60; pcb_t = 1.6;
cl      = 1;     // room around the board
wall    = 3;     // case wall
skirt_t = 1.4;   // outer part of the wall that belongs to the lid
fit     = 0.2;   // press-fit gap between parts
roof    = 2;     // lid thickness
cap_roof   = 1.2;   // top of the Pico cover (6 layers)
pico_clear = 0.5;   // air between the Pico and its cover (on top of the 26 mm margin)
deck_t  = 3;

$fn = 40;

// ---------- derived ----------
W = board_w + 2 * cl + 2 * wall;
D = board_d + 2 * cl + 2 * wall;
o = wall + cl;                                   // board corner inside the case
pcb_top = feet_h + pcb_t;
z_step  = pcb_top - 2;                           // where lid meets base
z_seam  = pcb_top + 1.5;                         // top of the base's inner tongue
T_keys  = pcb_top + key_h - key_stick_out;       // lid top
T_pico  = max(pcb_top + key_h, pcb_top + pico_h + pico_clear + cap_roof);   // cap top = key tops (higher only if the Pico needs it)
px      = o + pico_x0;                           // left edge of the Pico area in case coords
echo(str("Key tops ", pcb_top + key_h, " | lid top ", T_keys, " | Pico cover top ", T_pico, " (mm above the deck)"));

module rr(w, d, r) { hull() for (x = [r, w - r], y = [r, d - r]) translate([x, y]) circle(r = r); }
module outline() { rr(W, D, corner_r); }
module cavity()  { translate([wall, wall]) square([board_w + 2 * cl, board_d + 2 * cl]); }

module on_deck() { translate([0, 0, front_h]) rotate([angle, 0, 0]) children(); }

// ---------- 1. base ----------
module base() {
    hull() {                                     // the wedge (the printer's infill keeps it light)
        on_deck() linear_extrude(deck_t) outline();
        linear_extrude(1) projection() on_deck() linear_extrude(deck_t) outline();
    }
    on_deck() translate([0, 0, deck_t - 0.01]) {
        linear_extrude(z_step + 0.01) difference() { offset(delta = -0.05) outline(); cavity(); }   // full wall
        translate([0, 0, z_step]) linear_extrude(z_seam - z_step)                 // inner tongue
            difference() { offset(delta = -(skirt_t + fit)) outline(); cavity(); }
    }
}

// ---------- 2. lid (drawn in place; see "print layout" below) ----------
module key_holes() {
    for (i = [0:3], j = [0:3])
        translate([o + grid_x0 + i * key_pitch, o + grid_y0 + j * key_pitch])
            offset(r = 1) square(key_size + 2 * key_gap - 2, center = true);
}
module pico_opening() { translate([px, wall]) square([W - wall - px, D]); }   // open to the back for the USB plug

module lid() {
    translate([0, 0, deck_t]) {
        translate([0, 0, T_keys - roof]) linear_extrude(roof)
            difference() { outline(); key_holes(); pico_opening(); }
        translate([0, 0, z_step]) linear_extrude(T_keys - z_step - 0.01)
            difference() {
                outline();
                offset(delta = -skirt_t) outline();
                translate([px + 6, D - wall - 1]) square([W - px - 12, wall + 2]);   // USB cable exit (back)
            }
    }
}

// ---------- 3. cap over the Pico ----------
usb_slot = 10;    // open strip at the back of the cap where the USB cable comes out
cap_x    = px - 2; // overlaps the lid by 2 mm on the left

module cap_foot() { intersection() { outline(); translate([cap_x, -1]) square([W, D - usb_slot + 1]); } }

module cap() {
    translate([0, 0, deck_t]) {
        translate([0, 0, T_pico - cap_roof]) linear_extrude(cap_roof) cap_foot();                 // top
        translate([0, 0, T_keys]) linear_extrude(T_pico - cap_roof - T_keys + 0.01)      // side walls
            difference() {
                cap_foot();
                offset(delta = -skirt_t) cap_foot();
                translate([0, D - usb_slot - 2]) square([W + 10, 20]);                   // no back wall
            }
        translate([0, 0, T_keys - roof]) linear_extrude(T_pico - cap_roof - (T_keys - roof) + 0.01)   // inner walls that drop into the lid
            difference() {
                intersection() { translate([px + fit, wall + fit]) square([W - wall - px - 2 * fit, D]); cap_foot(); }
                translate([px + fit + 1.2, wall + fit + 1.2]) square([W, D]);
            }
    }
}

// ---------- what gets drawn ----------
part = "layout";   // "base", "lid", "cap", "assembly" or "layout" (all three on one plate)

module print_lid() { translate([0, 0, deck_t + T_keys]) mirror([0, 0, 1]) lid(); }    // top face down
module print_cap() { translate([0, 0, deck_t + T_pico]) mirror([0, 0, 1]) cap(); }

if (part == "base") base();
if (part == "lid") print_lid();
if (part == "cap") print_cap();
if (part == "assembly") { base(); on_deck() { lid(); cap(); } }
if (part == "layout") {          // all three on one print plate
    base();
    translate([0, D + 10, 0]) print_lid();
    translate([W + 8 - cap_x, 0, 0]) print_cap();
}
