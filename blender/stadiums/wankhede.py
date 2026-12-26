"""Wankhede Stadium (Churchgate, Mumbai) — 33,108 Capacity Coastal Open-Corner Ground."""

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
    "slug": "wankhede-stadium",
    "venueId": "wankhede-stadium-mumbai",
    "name": "Wankhede Stadium",
    "city": "Mumbai",
    "semiMinorX": 66.0,
    "semiMajorZ": 70.0,
    "boundaryX": 62.0,
    "boundaryZ": 66.0,
    "podiumH": 8.0,
    "lowerR": (2.6, 20.0),
    "lowerY": (1.5, 11.0),
    "lowerRows": 9,
    "clubR": (18.4, 20.8),
    "clubY": (15.0, 16.3),
    "upperR": (23.0, 41.0),
    "upperY": (20.3, 33.9),
    "upperRows": 9,
    "roofR": (18.0, 43.0),
    "roofY": (38.4, 41.4),
    "roofStyle": "wankhede-cantilever",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 44,
    "openCorners": [],
    "ends": {"north": "Garware Pavilion End", "south": "Tata End"},
    "scoreboardAngles": [135],
    "stands": [
        ("garware-pavilion", "Garware Pavilion", "GP", -30, 30, 1.45),
        ("north-stand", "North Stand", "NS", 30, 90, 1.2),
        ("sachin-tendulkar-stand", "Sachin Tendulkar Stand", "ST", 90, 150, 1.35),
        ("sunil-gavaskar-stand", "Sunil Gavaskar Stand", "SG", 150, 210, 1.3),
        ("vijay-merchant-stand", "Vijay Merchant Stand", "VM", 210, 270, 1.25),
        ("mca-stand", "MCA Stand", "MC", 270, 330, 1.25),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Wankhede_LowerBowl", SPEC, "lower", 0.0, 108))

    meshes.extend(build_corporate_ring_and_glass("Wankhede_HospitalityRing", "Wankhede_HospitalityGlass", SPEC, 108))

    # Asymmetric 5-level North/South vs 3-level East/West Upper Bowl
    meshes.append(build_chamfered_riser_bowl("Wankhede_UpperBowl", SPEC, "upper", 19.4, 108))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Authentic open-corner sea-breeze cantilevered roof sectors (gaps around 45° NE and 225° SW)
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def coastal_cantilever(theta: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.1 + math.cos(2.0 * theta) * 2.1

    sectors = [
        ("Wankhede_RoofNorth", -42, 42, 34),
        ("Wankhede_RoofEastSouth", 48, 222, 68),
        ("Wankhede_RoofWest", 228, 318, 38),
    ]
    for rname, a0, a1, segs in sectors:
        meshes.append(build_arc_canopy(rname, "mat_ptfe", SPEC, roof_prof, a0, a1, segs, coastal_cantilever, u_repeat=16.0))

    # Exterior Steel Truss Columns + Garware & MCA Pavilion Superstructures
    steel = ArchMesh("Wankhede_TrussColumns", "mat_steel")
    for _, a0, a1, _ in sectors:
        for deg in range(a0 + 3, a1 - 2, 14):
            th = math.radians(deg)
            cx, _, cz = oval_pt(SPEC, rr1 + 1.2, th, 0.0)
            h = ry1 + math.cos(2.0 * th) * 2.1 + 8.0
            steel.add_cylinder_y(cx, -8.0, cz, 0.8, 0.6, h, 8)
    meshes.append(steel)

    meshes.extend(build_integrated_pavilion_bay("Wankhede_N", SPEC, 0.0, 12.0, "mat_concrete"))
    meshes.extend(build_integrated_pavilion_bay("Wankhede_S", SPEC, 180.0, 11.0, "mat_concrete"))

    # 4 Tall Corner Floodlight Towers
    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
