"""ACA-VDCA Cricket Stadium (Visakhapatnam) — Coastal Open Bowl with Covered N/S Pavilions."""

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
    "slug": "aca-vdca-stadium",
    "venueId": "aca-vdca-stadium-visakhapatnam",
    "name": "ACA-VDCA Stadium",
    "city": "Visakhapatnam",
    "semiMinorX": 66.0,
    "semiMajorZ": 71.0,
    "boundaryX": 61.5,
    "boundaryZ": 66.5,
    "podiumH": 8.0,
    "lowerR": (3.2, 20.0),
    "lowerY": (1.4, 10.4),
    "lowerRows": 9,
    "clubR": (18.0, 21.0),
    "clubY": (12.2, 13.6),
    "upperR": (22.2, 39.5),
    "upperY": (17.0, 29.8),
    "upperRows": 9,
    "roofR": (19.5, 41.2),
    "roofY": (32.8, 35.4),
    "roofStyle": "aca-vdca-coastal-open",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 32,
    "openCorners": [],
    "ends": {"north": "Vizag Port End", "south": "Pavilion End"},
    "scoreboardAngles": [135, 315],
    "stands": [
        ("north-pavilion-vizag", "North Pavilion", "NP", -22.5, 22.5, 1.4),
        ("north-east-stand-vizag", "North-East Stand", "NE", 22.5, 67.5, 1.15),
        ("east-stand-vizag", "East Stand", "ES", 67.5, 112.5, 1.2),
        ("south-east-stand-vizag", "South-East Stand", "SE", 112.5, 157.5, 1.1),
        ("south-pavilion-vizag", "South Pavilion", "SP", 157.5, 202.5, 1.4),
        ("south-west-stand-vizag", "South-West Stand", "SW", 202.5, 247.5, 1.1),
        ("west-stand-vizag", "West Stand", "WS", 247.5, 292.5, 1.2),
        ("north-west-stand-vizag", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Vizag_LowerBowl", SPEC, "lower", 0.0, 100))

    corp_prof = [(17.6, 11.4), (17.6, 12.2), (21.2, 13.8), (25.0, 13.8), (25.0, 16.6), (21.6, 16.6)]
    meshes.append(build_oval_loft("Vizag_HospitalityRing", "mat_dark_steel", SPEC, corp_prof, 100))
    meshes.append(build_oval_loft("Vizag_HospitalityGlass", "mat_glass", SPEC, [(21.4, 13.8), (21.4, 16.4)], 100))

    meshes.append(build_chamfered_riser_bowl("Vizag_UpperBowl", SPEC, "upper", 16.2, 100))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Open coastal bowl with covered North & South hospitality pavilions
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    pav_prof = [(rr0 + (i / 4) * (rr1 - rr0), ry0 + (i / 4) * (ry1 - ry0)) for i in range(5)]

    def coastal_curve(_th: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.15

    meshes.append(build_arc_canopy("Vizag_NorthPavRoof", "mat_ptfe", SPEC, pav_prof, -30, 30, 24, coastal_curve))
    meshes.append(build_arc_canopy("Vizag_SouthPavRoof", "mat_ptfe", SPEC, pav_prof, 150, 210, 24, coastal_curve))

    steel = ArchMesh("Vizag_Columns", "mat_steel")
    for deg in list(range(-28, 29, 14)) + list(range(152, 209, 14)):
        th = math.radians(deg)
        cx, _, cz = oval_pt(SPEC, rr1 + 1.0, th, 0.0)
        steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.74, 0.54, ry1 + SPEC["podiumH"], 8)
    meshes.append(steel)

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
