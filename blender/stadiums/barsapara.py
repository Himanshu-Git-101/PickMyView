"""ACA Barsapara / Dr. Bhupen Hazarika Cricket Stadium (Guwahati) — 4 Segmented Curved Roofs."""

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
    "clubR": (18.9, 21.3),
    "clubY": (15.0, 16.3),
    "upperR": (23.5, 42.5),
    "upperY": (20.3, 34.8),
    "upperRows": 10,
    "roofR": (20.0, 44.5),
    "roofY": (39.3, 42.2),
    "roofStyle": "barsapara-curved-truss",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 38,
    "openCorners": [],
    "ends": {"north": "Pavilion End", "south": "Media End"},
    "scoreboardAngles": [125, 305],
    "stands": [
        ("north-pavilion-bar", "North ACA Pavilion", "NP", -22.5, 22.5, 1.35),
        ("north-east-stand-bar", "North-East Stand", "NE", 22.5, 67.5, 1.15),
        ("east-stand-bar", "East Stand", "ES", 67.5, 112.5, 1.25),
        ("south-east-stand-bar", "South-East Stand", "SE", 112.5, 157.5, 1.15),
        ("south-stand-bar", "South Media Center", "SM", 157.5, 202.5, 1.35),
        ("south-west-stand-bar", "South-West Stand", "SW", 202.5, 247.5, 1.15),
        ("west-stand-bar", "West Stand", "WS", 247.5, 292.5, 1.25),
        ("north-west-stand-bar", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Barsapara_LowerBowl", SPEC, "lower", 0.0, 108))

    meshes.extend(build_corporate_ring_and_glass("Barsapara_CorporateRing", "Barsapara_CorporateGlass", SPEC, 108))

    meshes.append(build_chamfered_riser_bowl("Barsapara_UpperBowl", SPEC, "upper", 19.4, 108))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # 4 distinct curved cantilevered roofs separated by 4 open floodlight corner gaps!
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def assam_wave(theta: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.35 + math.sin(theta * 4.0) * 1.05

    sectors = [
        ("Barsapara_NorthRoof", -39, 39),
        ("Barsapara_EastRoof", 51, 129),
        ("Barsapara_SouthRoof", 141, 219),
        ("Barsapara_WestRoof", 231, 309),
    ]
    for rname, a0, a1 in sectors:
        meshes.append(build_arc_canopy(rname, "mat_metal_roof", SPEC, roof_prof, a0, a1, 32, assam_wave, u_repeat=10.0))

    steel = ArchMesh("Barsapara_Columns", "mat_steel")
    for _, a0, a1 in sectors:
        for deg in range(a0 + 2, a1 - 1, 14):
            th = math.radians(deg)
            cx, _, cz = oval_pt(SPEC, rr1 + 1.1, th, 0.0)
            h = ry1 + math.sin(th * 4.0) * 1.05 + SPEC["podiumH"]
            steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.76, 0.54, h, 8)
    meshes.append(steel)

    # Curved bowl-integrated Assamese North ACA Clubhouse & South Media Center — zero exterior boxes
    meshes.extend(build_integrated_pavilion_bay(
        "Barsapara_N", SPEC, 0.0, 11.5, "mat_concrete",
        roof_cap_name="Barsapara_HeritageGreenRoof", roof_cap_mat="mat_dark_steel",
    ))
    meshes.extend(build_integrated_pavilion_bay("Barsapara_S", SPEC, 180.0, 11.0, "mat_concrete"))

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
