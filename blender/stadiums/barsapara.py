"""ACA Barsapara Cricket Stadium (Guwahati) — 40,000 Capacity Undulating Curved Truss Bowl."""

from __future__ import annotations

import math
from typing import Any

from blender.common_arch import (
    ArchMesh,
    build_aisles_and_balustrades,
    build_chamfered_riser_bowl,
    build_four_corner_towers,
    build_oval_loft,
    build_playing_field_kit,
    oval_pt,
)

SPEC: dict[str, Any] = {
    "slug": "barsapara-stadium",
    "venueId": "barsapara-stadium-guwahati",
    "name": "Barsapara Cricket Stadium",
    "city": "Guwahati",
    "semiMinorX": 67.0,
    "semiMajorZ": 72.0,
    "boundaryX": 62.5,
    "boundaryZ": 67.5,
    "podiumH": 9.0,
    "lowerR": (3.2, 20.5),
    "lowerY": (1.4, 11.0),
    "lowerRows": 10,
    "clubR": (18.5, 21.8),
    "clubY": (12.8, 14.2),
    "upperR": (23.0, 42.5),
    "upperY": (18.0, 32.5),
    "upperRows": 10,
    "roofR": (20.0, 44.5),
    "roofY": (35.5, 38.4),
    "roofStyle": "barsapara-curved-truss",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 38,
    "openCorners": [],
    "ends": {"north": "Pavilion End", "south": "Assam End"},
    "scoreboardAngles": [125, 305],
    "stands": [
        ("north-pavilion-bar", "North Pavilion", "NP", -22.5, 22.5, 1.35),
        ("north-east-stand-bar", "North-East Stand", "NE", 22.5, 67.5, 1.15),
        ("east-stand-bar", "East Stand", "ES", 67.5, 112.5, 1.25),
        ("south-east-stand-bar", "South-East Stand", "SE", 112.5, 157.5, 1.15),
        ("south-stand-bar", "South Stand", "SS", 157.5, 202.5, 1.3),
        ("south-west-stand-bar", "South-West Stand", "SW", 202.5, 247.5, 1.15),
        ("west-stand-bar", "West Stand", "WS", 247.5, 292.5, 1.25),
        ("north-west-stand-bar", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Barsapara_LowerBowl", SPEC, "lower", 0.0, 108))

    corp_prof = [(18.0, 12.0), (18.0, 12.8), (21.8, 14.5), (25.8, 14.5), (25.8, 17.6), (22.4, 17.6)]
    meshes.append(build_oval_loft("Barsapara_CorporateRing", "mat_dark_steel", SPEC, corp_prof, 108))
    meshes.append(build_oval_loft("Barsapara_CorporateGlass", "mat_glass", SPEC, [(22.0, 14.5), (22.0, 17.3)], 108))

    meshes.append(build_chamfered_riser_bowl("Barsapara_UpperBowl", SPEC, "upper", 17.2, 108))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def assam_wave(theta: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.35 + math.sin(theta * 4.0) * 1.15

    meshes.append(build_oval_loft("Barsapara_CurvedRoof", "mat_metal_roof", SPEC, roof_prof, 116, assam_wave, u_repeat=30.0))

    steel = ArchMesh("Barsapara_Columns", "mat_steel")
    for i in range(32):
        th = (i / 32) * math.tau
        cx, _, cz = oval_pt(SPEC, rr1 + 1.1, th, 0.0)
        h = ry1 + math.sin(th * 4.0) * 1.15 + SPEC["podiumH"]
        steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.76, 0.54, h, 8)
    meshes.append(steel)

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
