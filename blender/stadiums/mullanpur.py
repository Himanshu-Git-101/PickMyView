"""Maharaja Yadavindra Singh Intl Cricket Stadium (Mullanpur) — Partial Pleated Roofs & 6 Masts."""

from __future__ import annotations

import math
from typing import Any

from blender.common_arch import (
    ArchMesh,
    build_aisles_and_balustrades,
    build_arc_canopy,
    build_chamfered_riser_bowl,
    build_corporate_ring_and_glass,
    build_integrated_pavilion_bay,
    build_oval_loft,
    build_playing_field_kit,
    build_six_mast_towers,
    oval_pt,
)

SPEC: dict[str, Any] = {
    "slug": "mullanpur-stadium",
    "venueId": "mullanpur-stadium-mohali",
    "name": "Maharaja Yadavindra Singh Stadium",
    "city": "New Chandigarh",
    "semiMinorX": 69.0,
    "semiMajorZ": 74.0,
    "boundaryX": 64.5,
    "boundaryZ": 69.5,
    "podiumH": 9.5,
    "lowerR": (3.2, 20.5),
    "lowerY": (1.4, 10.8),
    "lowerRows": 10,
    "clubR": (18.9, 21.3),
    "clubY": (14.8, 16.1),
    "upperR": (23.5, 43.5),
    "upperY": (20.1, 34.9),
    "upperRows": 10,
    "roofR": (20.5, 45.5),
    "roofY": (39.4, 42.2),
    "roofStyle": "mullanpur-modern-truss",
    "floodlightStyle": "six-mast-towers",
    "corporateBoxes": 46,
    "openCorners": [],
    "ends": {"north": "Maharaja Pavilion End", "south": "Media End"},
    "scoreboardAngles": [45, 225],
    "stands": [
        ("north-pavilion-mul", "Maharaja Yadavindra Singh Pavilion", "NP", -22.5, 22.5, 1.4),
        ("harbhajan-singh-stand", "Harbhajan Singh Stand", "HS", 22.5, 67.5, 1.2),
        ("east-stand-mul", "East Terrace Stand", "ES", 67.5, 112.5, 1.25),
        ("south-east-stand-mul", "South-East Stand", "SE", 112.5, 157.5, 1.15),
        ("yuvraj-singh-stand", "Yuvraj Singh Stand", "YS", 157.5, 202.5, 1.35),
        ("harmanpreet-kaur-stand", "Harmanpreet Kaur Stand", "HK", 202.5, 247.5, 1.2),
        ("west-stand-mul", "West Terrace Stand", "WS", 247.5, 292.5, 1.25),
        ("north-west-stand-mul", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Mullanpur_LowerBowl", SPEC, "lower", 0.0, 108))

    meshes.extend(build_corporate_ring_and_glass("Mullanpur_CorporateRing", "Mullanpur_CorporateGlass", SPEC, 108))

    meshes.append(build_chamfered_riser_bowl("Mullanpur_UpperBowl", SPEC, "upper", 19.2, 108))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Partial segmented modern pleated cantilevered canopies (NOT a closed Motera 360° ring)
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def modern_pleat(theta: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.15 + abs(math.sin(theta * 18.0)) * 0.45

    sectors = [
        ("Mullanpur_NorthRoof", -40, 40),
        ("Mullanpur_EastRoof", 48, 132),
        ("Mullanpur_SouthRoof", 140, 220),
        ("Mullanpur_WestRoof", 228, 312),
    ]
    for rname, a0, a1 in sectors:
        meshes.append(build_arc_canopy(rname, "mat_ptfe", SPEC, roof_prof, a0, a1, 34, modern_pleat, u_repeat=10.0))

    steel = ArchMesh("Mullanpur_TrussColumns", "mat_steel")
    for _, a0, a1 in sectors:
        for deg in range(a0 + 2, a1 - 1, 12):
            th = math.radians(deg)
            cx, _, cz = oval_pt(SPEC, rr1 + 1.1, th, 0.0)
            steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.72, 0.52, ry1 + SPEC["podiumH"], 8)
    meshes.append(steel)

    meshes.extend(build_integrated_pavilion_bay("Mullanpur_N", SPEC, 0.0, 12.0, "mat_concrete"))
    meshes.extend(build_integrated_pavilion_bay("Mullanpur_S", SPEC, 180.0, 10.5, "mat_concrete"))

    meshes.extend(build_six_mast_towers(SPEC))
    return meshes
