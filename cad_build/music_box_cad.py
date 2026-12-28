import math
from build123d import *

"""
Haute-Horlogerie Ultra-Fine Music-Box Housing (real mm, centered on Z-axis).
Three.js mapping: scale = 0.02, rotate -90 deg around X -> (x, y, z)_cad => (x*0.02, z*0.02, -y*0.02)_three.
Front in Three.js (+Z) corresponds to -Y in CAD (azimuth -90 deg).
"""

PILASTER_ANGLES_DEG = [0, 60, 120, 180, 240, 300]
KEY_AZIMUTH_DEG = -30.0  # Open bay between 300 deg and 0 deg -> front-right in Three.js

# ---------------------------------------------------------------------------
# Solid 0: 60-Fluted Obsidian-Lacquer Double-Ogee Pedestal Foot (z = -89.0 .. -72.0)
# ---------------------------------------------------------------------------
foot_pts = [
    (0.0, -87.4),
    (64.0, -87.4),
    (65.8, -89.0),
    (82.4, -89.0),
    (84.0, -87.2),
    (84.0, -81.8),
    (81.8, -79.4),
    (79.6, -77.6),
    (77.4, -74.6),
    (75.8, -72.0),
    (0.0, -72.0),
]
with BuildPart() as p_foot:
    with BuildSketch(Plane.XZ):
        Polygon(foot_pts)
    revolve(axis=Axis.Z)
    # 60 CNC-milled fine watchmaker vertical flutes around lower rim
    for i in range(60):
        rad = math.radians(i * 6.0)
        with Locations((84.3 * math.cos(rad), 84.3 * math.sin(rad), -84.3)):
            Cylinder(radius=1.32, height=9.2, mode=Mode.SUBTRACT)

plinth_foot = p_foot.part.solids()[0]

# ---------------------------------------------------------------------------
# Solid 1: Classical Turned Baluster Colonnade & Pearled Flange (z = -72.0 .. -45.5)
# ---------------------------------------------------------------------------
# Pre-build a classical turned vase baluster profile revolved around Z
baluster_pts = [
    (0.0, -69.6),
    (3.35, -69.6),
    (3.35, -68.2),
    (2.50, -67.2),
    (2.85, -65.8),
    (2.20, -64.4),
    (2.65, -60.5),   # classical swelling vase belly
    (1.90, -55.0),   # slender tapered waist
    (2.45, -50.6),   # necking ring
    (2.15, -49.4),
    (3.35, -48.1),   # flared capital
    (3.35, -47.0),
    (0.0, -47.0),
]
with BuildPart() as p_baluster:
    with BuildSketch(Plane.XZ):
        Polygon(baluster_pts)
    revolve(axis=Axis.Z)
baluster_proto = p_baluster.part.solids()[0]

with BuildPart() as p_colonnade:
    # Lower chamfered seating flange
    lower_flange_pts = [
        (62.0, -72.0),
        (76.8, -72.0),
        (76.8, -70.1),
        (75.0, -69.0),
        (62.0, -69.0),
    ]
    with BuildSketch(Plane.XZ):
        Polygon(lower_flange_pts)
    revolve(axis=Axis.Z)

    # 24 faceted milgrain gold beads encircling the lower gallery ledge (razor-sharp specular glints, lightweight mesh)
    for i in range(24):
        rad = math.radians(i * 15.0 + 7.5)
        with Locations((74.6 * math.cos(rad), 74.6 * math.sin(rad), -69.2)):
            with BuildSketch():
                RegularPolygon(radius=1.2, side_count=8)
            extrude(amount=1.6, both=True)

    # Upper gallery ceiling ring
    upper_ring_pts = [
        (58.0, -47.5),
        (73.2, -47.5),
        (73.2, -45.5),
        (58.0, -45.5),
    ]
    with BuildSketch(Plane.XZ):
        Polygon(upper_ring_pts)
    revolve(axis=Axis.Z)

    # 6 classical turned vase balusters fused cleanly into lower flange and upper ring
    for deg in PILASTER_ANGLES_DEG:
        rad = math.radians(deg)
        add(baluster_proto.moved(Pos(67.5 * math.cos(rad), 67.5 * math.sin(rad), 0)))

gallery_colonnade = p_colonnade.part.solids()[0]

# ---------------------------------------------------------------------------
# Solid 2: Swiss Skeletonized Inner Movement Core & Tri-Arm Bridge (z = -72.0 .. -47.5)
# ---------------------------------------------------------------------------
with BuildPart() as p_bridge:
    with Locations((0, 0, -59.75)):
        Cylinder(radius=32.0, height=24.5)
    with Locations((0, 0, -59.75)):
        Cylinder(radius=23.5, height=26.0, mode=Mode.SUBTRACT)

    barrel_lip_pts = [
        (23.5, -72.0),
        (36.0, -72.0),
        (36.0, -69.2),
        (23.5, -69.2),
    ]
    with BuildSketch(Plane.XZ):
        Polygon(barrel_lip_pts)
    revolve(axis=Axis.Z)

    # 3 cantilevered skeletonized horological bridge arms fused solidly into barrel
    for deg in [60, 180, 300]:
        rad = math.radians(deg)
        mx = 42.0 * math.cos(rad)
        my = 42.0 * math.sin(rad)
        bx = 55.5 * math.cos(rad)
        by = 55.5 * math.sin(rad)
        with Locations(Pos(mx, my, -59.5) * Rot(0, 0, deg)):
            Box(32.0, 9.2, 4.6)
        sx = 43.5 * math.cos(rad)
        sy = 43.5 * math.sin(rad)
        with Locations(Pos(sx, sy, -59.5) * Rot(0, 0, deg)):
            Box(12.5, 3.6, 6.2, mode=Mode.SUBTRACT)
        with Locations((bx, by, -59.5)):
            Cylinder(radius=4.8, height=5.8)
        with Locations((bx, by, -59.5)):
            Cylinder(radius=2.0, height=7.0, mode=Mode.SUBTRACT)

clockwork_bridge = p_bridge.part.solids()[0]

# ---------------------------------------------------------------------------
# Solid 3: 72-Notch Coin-Edge Watchmaker Top Bezel & Dome Rabbet (z = -45.5 .. -39.0)
# ---------------------------------------------------------------------------
bezel_pts = [
    (0.0, -45.5),
    (73.2, -45.5),
    (73.2, -44.2),
    (71.5, -43.5),
    (71.5, -41.0),
    (72.1, -40.4),
    (72.1, -39.5),
    (70.4, -39.0),
    (62.4, -39.0),
    (61.8, -39.6),
    (61.8, -41.2),  # Precision crystal cloche rabbet seat
    (59.4, -41.2),
    (59.4, -40.8),
    (0.0, -40.8),
]
with BuildPart() as p_bezel:
    with BuildSketch(Plane.XZ):
        Polygon(bezel_pts)
    revolve(axis=Axis.Z)
    # 72 fine coin-edge knurl notches around the upper bezel shoulder
    for i in range(72):
        rad = math.radians(i * 5.0)
        with Locations((72.3 * math.cos(rad), 72.3 * math.sin(rad), -39.9)):
            Cylinder(radius=0.82, height=1.9, mode=Mode.SUBTRACT)

bezel_crown = p_bezel.part.solids()[0]

# ---------------------------------------------------------------------------
# Solid 4: Sculpted 12-Petal Botanical Filigree Stem Rosette (z = -40.8 .. -35.2)
# ---------------------------------------------------------------------------
with BuildPart() as p_rosette:
    rosette_pts = [
        (2.05, -40.8),
        (12.2, -40.8),
        (12.2, -39.5),
        (9.6, -38.4),
        (6.6, -37.0),
        (4.8, -35.2),
        (2.05, -35.2),
    ]
    with BuildSketch(Plane.XZ):
        Polygon(rosette_pts)
    revolve(axis=Axis.Z)
    for i in range(12):
        rad = math.radians(i * 30.0)
        with Locations((9.8 * math.cos(rad), 9.8 * math.sin(rad), -39.5)):
            Cylinder(radius=2.1, height=2.2)
        rad_b = math.radians(i * 30.0 + 15.0)
        with Locations((11.6 * math.cos(rad_b), 11.6 * math.sin(rad_b), -39.4)):
            with BuildSketch():
                RegularPolygon(radius=1.0, side_count=8)
            extrude(amount=1.3, both=True)

stem_rosette = p_rosette.part.solids()[0]

# ---------------------------------------------------------------------------
# Solid 5: 20-Tine Graduated Precision Swiss Music-Box Comb (front-left bay)
# ---------------------------------------------------------------------------
comb_angle = math.radians(-106.0)
comb_cx = 50.0 * math.cos(comb_angle)
comb_cy = 50.0 * math.sin(comb_angle)
comb_rot_deg = -16.0

with BuildPart() as p_comb:
    with Locations(Pos(0, 0, -69.5)):
        Box(26.0, 6.4, 5.0)
    # 2 machined resonator mounting bosses
    with Locations(Pos(-9.0, -0.4, -66.6)):
        Cylinder(radius=1.6, height=1.2)
    with Locations(Pos(9.0, -0.4, -66.6)):
        Cylinder(radius=1.6, height=1.2)
    # 20 crisp graduated razor-fine steel tines
    for i in range(20):
        tx = -11.4 + i * 1.20
        tine_len = 5.2 + (i / 19.0) * 4.4
        with Locations(Pos(tx, 3.1 + tine_len * 0.5, -67.6)):
            Box(0.76, tine_len, 1.15)

music_comb = p_comb.part.moved(Pos(comb_cx, comb_cy, 0) * Rot(0, 0, comb_rot_deg)).solids()[0]

# ---------------------------------------------------------------------------
# Solid 6: Ornate Royal Double-Scroll Pierced Filigree Winding Key (-30 deg)
# ---------------------------------------------------------------------------
with BuildPart() as p_key:
    shaft_pts = [
        (0.0, -10.0),
        (1.8, -10.0),
        (1.8, -1.6),
        (3.5, -1.6),
        (3.5, 1.8),
        (2.1, 3.2),
        (1.5, 6.2),
        (2.2, 8.6),
        (1.6, 10.6),
        (2.6, 14.8),
        (1.9, 17.5),
        (0.0, 17.5),
    ]
    with BuildSketch(Plane.XZ):
        Polygon(shaft_pts)
    revolve(axis=Axis.Z)
key_shaft = p_key.part.moved(Rot(0, 90, 0))

with BuildPart() as p_bow:
    with BuildSketch(Plane.XZ):
        with Locations((24.2, 6.2)):
            Ellipse(8.2, 6.0)
        with Locations((24.2, -6.2)):
            Ellipse(8.2, 6.0)
        with Locations((18.6, 0.0)):
            Rectangle(6.2, 7.2)
        # Ornamental crown scroll buds on outer tips
        with Locations((31.2, 0.0)):
            Circle(2.8)
        with Locations((24.2, 12.6)):
            Circle(2.0)
        with Locations((24.2, -12.6)):
            Circle(2.0)
        # Pierced filigree apertures
        with Locations((24.6, 6.2)):
            Ellipse(4.8, 3.2, mode=Mode.SUBTRACT)
        with Locations((24.6, -6.2)):
            Ellipse(4.8, 3.2, mode=Mode.SUBTRACT)
        with Locations((28.0, 0.0)):
            Circle(2.0, mode=Mode.SUBTRACT)
    extrude(amount=2.3, both=True)

key_combined = (key_shaft + p_bow.part)
key_rad = math.radians(KEY_AZIMUTH_DEG)
key_mount_r = 68.5
key_mount_x = key_mount_r * math.cos(key_rad)
key_mount_y = key_mount_r * math.sin(key_rad)
key_mount_z = -59.5
winding_key = key_combined.moved(
    Pos(key_mount_x, key_mount_y, key_mount_z) * Rot(0, 0, KEY_AZIMUTH_DEG)
).solids()[0]

# ---------------------------------------------------------------------------
# Solid 7: 16-Facet Brilliant-Cut Diamond Crystal Finial & Lotus Collet (z = 84.5 .. 97.4)
# ---------------------------------------------------------------------------
with BuildPart() as p_finial:
    collet_pts = [
        (0.0, 84.5),
        (7.2, 84.5),
        (7.2, 85.8),
        (5.6, 86.8),
        (0.0, 86.8),
    ]
    with BuildSketch(Plane.XZ):
        Polygon(collet_pts)
    revolve(axis=Axis.Z)
    # 6 sculpted prong claws around collet rim
    for i in range(6):
        rad = math.radians(i * 60.0)
        with Locations(Pos(5.8 * math.cos(rad), 5.8 * math.sin(rad), 87.2) * Rot(0, 0, i * 60.0)):
            Box(1.8, 1.4, 2.4)
    # 16-facet brilliant-cut diamond (pavilion -> girdle -> crown -> flat table)
    with BuildSketch(Plane.XY.offset(86.4)):
        RegularPolygon(radius=2.4, side_count=16)
    with BuildSketch(Plane.XY.offset(91.8)):
        RegularPolygon(radius=7.4, side_count=16)
    with BuildSketch(Plane.XY.offset(96.4)):
        RegularPolygon(radius=4.3, side_count=16)
    with BuildSketch(Plane.XY.offset(97.2)):
        RegularPolygon(radius=3.8, side_count=16)
    loft()

crown_finial = p_finial.part.solids()[0]

# ---------------------------------------------------------------------------
# Solids 8..10: 3 Horological Synthetic Ruby Pivot Jewels on Bridge Arbor Bosses
# ---------------------------------------------------------------------------
ruby_jewels = []
for deg in [60, 180, 300]:
    rad = math.radians(deg)
    rx = 55.5 * math.cos(rad)
    ry = 55.5 * math.sin(rad)
    with BuildPart() as p_ruby:
        ruby_pts = [
            (0.0, -56.6),
            (2.5, -56.6),
            (2.5, -55.9),
            (1.6, -55.4),
            (0.0, -55.4),
        ]
        with BuildSketch(Plane.XZ):
            Polygon(ruby_pts)
        revolve(axis=Axis.Z)
    ruby_jewels.append(p_ruby.part.moved(Pos(rx, ry, 0)).solids()[0])

# ---------------------------------------------------------------------------
# Solids 11..16: 6 Machined Watchmaker Hex-Socket Cap Screws with Stepped Washers
# ---------------------------------------------------------------------------
hex_screws = []
for deg in PILASTER_ANGLES_DEG:
    rad = math.radians(deg)
    sx = 66.4 * math.cos(rad)
    sy = 66.4 * math.sin(rad)
    with BuildPart() as p_bolt:
        bolt_pts = [
            (0.0, -39.0),
            (2.85, -39.0),   # stepped washer skirt
            (2.85, -38.55),
            (2.45, -38.55),
            (2.45, -37.55),
            (2.05, -37.15),
            (0.0, -37.15),
        ]
        with BuildSketch(Plane.XZ):
            Polygon(bolt_pts)
        revolve(axis=Axis.Z)
        with Locations((0, 0, -38.05)):
            with BuildSketch():
                RegularPolygon(radius=1.25, side_count=6)
            extrude(amount=1.2, mode=Mode.SUBTRACT)
    hex_screws.append(p_bolt.part.moved(Pos(sx, sy, 0)).solids()[0])

result = Compound(
    children=[
        plinth_foot,        # solid 0
        gallery_colonnade,  # solid 1
        clockwork_bridge,   # solid 2
        bezel_crown,        # solid 3
        stem_rosette,       # solid 4
        music_comb,         # solid 5
        winding_key,        # solid 6
        crown_finial,       # solid 7
        *ruby_jewels,       # solids 8..10
        *hex_screws,        # solids 11..16
    ]
)
