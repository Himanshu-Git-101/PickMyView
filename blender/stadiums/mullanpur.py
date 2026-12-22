"""Maharaja Yadavindra Singh Intl Cricket Stadium (Mullanpur, New Chandigarh) — 38,000 Cap."""

from __future__ import annotations

import math
from typing import Any

from blender.common_arch import (
    ArchMesh,
    build_aisles_and_balustrades,
    build_chamfered_riser_bowl,
    build_oval_loft,
    build_playing_field_kit,
    build_six_mast_towers,
    oval_pt,
)

SPEC: dict[str, Any] = {
    "slug": "mullanpur-stadium",
    "venueId": "mullanpur-stadium-mohali",
    "name": "Mullanpur Cricket Stadium",
    "city": "New Chandigarh",
    "semiMinorX": 69.0,
    "semiMajorZ": 74.0,
    "boundaryX": 64.5,
    "boundaryZ": 69.5,
    "podiumH": 9.5,
    "lowerR": (3.2, 20.5),
    "lowerY": (1.4, 10.8),
    "lowerRows": 10,
    "clubR": (18.5, 22.0),
    "clubY": (12.8, 14.2),
    "upperR": (23.2, 43.5),
    "upperY": (18.0, 32.8),
    "upperRows": 10,
    "roofR": (20.5, 45.5),
    "roofY": (35.8, 38.6),
    "roofStyle": "mullanpur-modern-truss",
    "floodlightStyle": "six-mast-towers",
    "corporateBoxes": 46,
    "openCorners": [],
    "ends": {"north": "Pavilion End", "south": "Media End"},
    "scoreboardAngles": [45, 225],
    "stands": [
        ("north-pavilion-mul", "North Pavilion", "NP", -22.5, 22.5, 1.4),
        ("harbhajan-singh-stand", "Harbhajan Singh Stand", "HS", 22.5, 67.5, 1.2),
        ("east-stand-mul", "East Stand", "ES", 67.5, 112.5, 1.25),
        ("south-east-stand-mul", "South-East Stand", "SE", 112.5, 157.5, 1.15),
        ("yuvraj-singh-stand", "Yuvraj Singh Stand", "YS", 157.5, 202.5, 1.35),
        ("south-west-stand-mul", "South-West Stand", "SW", 202.5, 247.5, 1.15),
        ("west-stand-mul", "West Stand", "WS", 247.5, 292.5, 1.25),
        ("north-west-stand-mul", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Mullanpur_LowerBowl", SPEC, "lower", 0.0, 108))

    corp_prof = [(18.0, 12.0), (18.0, 12.8), (22.0, 14.5), (26.2, 14.5), (26.2, 17.6), (22.6, 17.6)]
    meshes.append(build_oval_loft("Mullanpur_CorporateRing", "mat_dark_steel", SPEC, corp_prof, 108))
    meshes.append(build_oval_loft("Mullanpur_CorporateGlass", "mat_glass", SPEC, [(22.2, 14.5), (22.2, 17.3)], 108))

    meshes.append(build_chamfered_riser_bowl("Mullanpur_UpperBowl", SPEC, "upper", 17.2, 108))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Crisp radial modern truss PTFE canopy
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def modern_pleat(theta: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.15 + abs(math.sin(theta * 18.0)) * 0.45

    meshes.append(build_oval_loft("Mullanpur_ModernRoof", "mat_ptfe", SPEC, roof_prof, 120, modern_pleat, u_repeat=36.0))

    steel = ArchMesh("Mullanpur_TrussColumns", "mat_steel")
    for i in range(36):
        th = (i / 36) * math.tau
        cx, _, cz = oval_pt(SPEC, rr1 + 1.1, th, 0.0)
        steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.72, 0.52, ry1 + SPEC["podiumH"], 8)
    meshes.append(steel)

    meshes.extend(build_six_mast_towers(SPEC))
    return meshes
