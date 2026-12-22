"""Rajiv Gandhi International Cricket Stadium (Uppal, Hyderabad) — Twin PTFE Wing Canopies."""

from __future__ import annotations

import math
from typing import Any

from blender.common_arch import (
    ArchMesh,
    build_aisles_and_balustrades,
    build_arc_canopy,
    build_chamfered_riser_bowl,
    build_four_corner_towers,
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
    "clubR": (18.5, 21.5),
    "clubY": (12.8, 14.2),
    "upperR": (23.0, 43.0),
    "upperY": (17.8, 32.5),
    "upperRows": 10,
    "roofR": (20.0, 44.5),
    "roofY": (35.5, 39.2),
    "roofStyle": "rajiv-gandhi-wing-canopy",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 48,
    "openCorners": [],
    "ends": {"north": "Pavilion End", "south": "V.V.S. Laxman End"},
    "scoreboardAngles": [140, 320],
    "stands": [
        ("north-pavilion", "North Pavilion", "NP", -22.5, 22.5, 1.4),
        ("north-east-stand", "North-East Stand", "NE", 22.5, 67.5, 1.15),
        ("east-stand-upper", "East Stand", "ES", 67.5, 112.5, 1.25),
        ("south-east-stand", "South-East Stand", "SE", 112.5, 157.5, 1.15),
        ("vvs-laxman-pavilion", "V.V.S. Laxman Pavilion", "VL", 157.5, 202.5, 1.4),
        ("south-west-stand", "South-West Stand", "SW", 202.5, 247.5, 1.15),
        ("west-stand-upper", "West Stand", "WS", 247.5, 292.5, 1.25),
        ("north-west-stand", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Uppal_LowerBowl", SPEC, "lower", 0.0, 108))

    corp_prof = [(18.0, 12.0), (18.0, 12.8), (21.8, 14.5), (26.2, 14.5), (26.2, 17.4), (22.5, 17.4)]
    meshes.append(build_oval_loft("Uppal_CorporateRing", "mat_dark_steel", SPEC, corp_prof, 108))
    meshes.append(build_oval_loft("Uppal_CorporateGlass", "mat_glass", SPEC, [(22.0, 14.5), (22.0, 17.2)], 108))

    meshes.append(build_chamfered_riser_bowl("Uppal_UpperBowl", SPEC, "upper", 17.0, 108))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Signature twin high-arched East & West scalloped PTFE wing canopies
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    wing_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def wing_arch(theta: float, v: float) -> float:
        return math.sin(v * math.pi) * 2.2 + abs(math.sin(theta * 6.0)) * 1.6

    meshes.append(build_arc_canopy("Uppal_WingEastPTFE", "mat_ptfe", SPEC, wing_prof, 40, 140, 42, wing_arch, u_repeat=18.0))
    meshes.append(build_arc_canopy("Uppal_WingWestPTFE", "mat_ptfe", SPEC, wing_prof, 220, 320, 42, wing_arch, u_repeat=18.0))

    # Shorter North & South Pavilion overhangs (open corners left airy)
    pav_prof = [(rr0 + 4.5 + (i / 4) * (rr1 - rr0 - 4.5), ry0 - 1.5 + (i / 4) * 3.0) for i in range(5)]
    meshes.append(build_arc_canopy("Uppal_NorthPavRoof", "mat_ptfe", SPEC, pav_prof, -26, 26, 22, None, u_repeat=8.0))
    meshes.append(build_arc_canopy("Uppal_SouthPavRoof", "mat_ptfe", SPEC, pav_prof, 154, 206, 22, None, u_repeat=8.0))

    steel = ArchMesh("Uppal_WingColumns", "mat_steel")
    for deg in list(range(40, 141, 12)) + list(range(220, 321, 12)):
        th = math.radians(deg)
        cx, _, cz = oval_pt(SPEC, rr1 + 1.2, th, 0.0)
        steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.85, 0.62, ry1 + 1.4 + SPEC["podiumH"], 8)
    meshes.append(steel)

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
