"""Rajiv Gandhi International Cricket Stadium (Uppal, Hyderabad) — N/S Scalloped PTFE Canopies."""

from __future__ import annotations

import math
from typing import Any

from blender.common_arch import (
    ArchMesh,
    build_aisles_and_balustrades,
    build_arc_canopy,
    build_chamfered_riser_bowl,
    build_corporate_ring_and_glass,
    build_four_corner_towers,
    build_integrated_pavilion_bay,
    build_oval_loft,
    build_playing_field_kit,
    oval_pt,
)

SPEC: dict[str, Any] = {
    "slug": "rajiv-gandhi-stadium",
    "venueId": "rajiv-gandhi-stadium-hyderabad",
    "name": "Rajiv Gandhi Intl Stadium",
    "city": "Hyderabad",
    "semiMinorX": 68.0,
    "semiMajorZ": 73.0,
    "boundaryX": 63.5,
    "boundaryZ": 68.5,
    "podiumH": 9.0,
    "lowerR": (3.2, 20.5),
    "lowerY": (1.4, 10.8),
    "lowerRows": 10,
    "clubR": (18.9, 21.3),
    "clubY": (14.8, 16.1),
    "upperR": (23.5, 43.0),
    "upperY": (20.1, 34.8),
    "upperRows": 10,
    "roofR": (20.0, 44.5),
    "roofY": (39.3, 43.0),
    "roofStyle": "rajiv-gandhi-wing-canopy",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 48,
    "openCorners": [],
    "ends": {"north": "North Pavilion End", "south": "V.V.S. Laxman Pavilion End"},
    "scoreboardAngles": [140, 320],
    "stands": [
        ("north-pavilion-hyd", "North Pavilion", "NP", -22.5, 22.5, 1.4),
        ("shivlal-yadav-stand-hyd", "Shivlal Yadav Stand", "SY", 22.5, 67.5, 1.15),
        ("east-stand-hyd", "East Stand", "ES", 67.5, 112.5, 1.2),
        ("arshad-ayub-stand-hyd", "Arshad Ayub Stand", "AA", 112.5, 157.5, 1.15),
        ("vvs-laxman-pavilion-hyd", "V.V.S. Laxman Pavilion", "VL", 157.5, 202.5, 1.45),
        ("south-west-stand-hyd", "South-West Stand", "SW", 202.5, 247.5, 1.15),
        ("west-stand-hyd", "West Stand", "WS", 247.5, 292.5, 1.2),
        ("north-west-stand-hyd", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Uppal_LowerBowl", SPEC, "lower", 0.0, 108))

    meshes.extend(build_corporate_ring_and_glass("Uppal_CorporateRing", "Uppal_CorporateGlass", SPEC, 108))

    meshes.append(build_chamfered_riser_bowl("Uppal_UpperBowl", SPEC, "upper", 19.2, 108))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Real-world Shashi Prabhu design: soaring scalloped PTFE canopies over NORTH & SOUTH Pavilions
    # while East & West general stands stay authentically open-air!
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    wing_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def scalloped_ptfe(theta: float, v: float) -> float:
        return math.sin(v * math.pi) * 2.1 + abs(math.sin(theta * 8.0)) * 1.65

    meshes.append(build_arc_canopy("Uppal_NorthCanopyPTFE", "mat_ptfe", SPEC, wing_prof, -56, 56, 46, scalloped_ptfe, u_repeat=16.0))
    meshes.append(build_arc_canopy("Uppal_SouthCanopyPTFE", "mat_ptfe", SPEC, wing_prof, 124, 236, 46, scalloped_ptfe, u_repeat=16.0))
    meshes.append(build_arc_canopy("Uppal_EastShadeRoof", "mat_metal_roof", SPEC, wing_prof, 70, 110, 20, lambda _th, v: math.sin(v * math.pi) * 0.8))
    meshes.append(build_arc_canopy("Uppal_WestShadeRoof", "mat_metal_roof", SPEC, wing_prof, 250, 290, 20, lambda _th, v: math.sin(v * math.pi) * 0.8))

    # Exterior RCC buttress mast pylons & tension tie-backs supporting North & South canopies + 4 spiral ramp towers
    steel = ArchMesh("Uppal_ButtressMasts_Steel", "mat_steel")
    for deg in list(range(-52, 53, 12)) + list(range(128, 233, 12)):
        th = math.radians(deg)
        cx, _, cz = oval_pt(SPEC, rr1 + 1.5, th, 0.0)
        steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.92, 0.65, ry1 + 5.2 + SPEC["podiumH"], 8)
        tx, _, tz = oval_pt(SPEC, rr1 - 3.5, th, 0.0)
        steel.add_cylinder_y((cx + tx) * 0.5, ry1 - 1.5, (cz + tz) * 0.5, 0.28, 0.22, 5.2, 6)
    meshes.append(steel)

    # Curved bowl-integrated North & South HCA Pavilions — zero exterior protruding boxes or cylinders
    meshes.extend(build_integrated_pavilion_bay("Uppal_N", SPEC, 0.0, 11.5, "mat_concrete"))
    meshes.extend(build_integrated_pavilion_bay("Uppal_S", SPEC, 180.0, 12.0, "mat_concrete"))

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
