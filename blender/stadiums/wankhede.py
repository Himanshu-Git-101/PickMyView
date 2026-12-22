"""Wankhede Stadium (Churchgate, Mumbai) — 33,108 Capacity Coastal Ground."""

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
    "clubR": (18.0, 20.2),
    "clubY": (13.0, 14.2),
    "upperR": (22.4, 41.0),
    "upperY": (18.2, 31.8),
    "upperRows": 9,
    "roofR": (18.0, 43.0),
    "roofY": (34.5, 37.5),
    "roofStyle": "wankhede-cantilever",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 44,
    "openCorners": [45, 225],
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

    corp_prof = [(17.4, 12.1), (17.4, 12.9), (21.2, 14.6), (25.5, 14.6), (25.5, 17.4), (22.0, 17.4)]
    meshes.append(build_oval_loft("Wankhede_HospitalityRing", "mat_dark_steel", SPEC, corp_prof, 108))
    meshes.append(build_oval_loft("Wankhede_HospitalityGlass", "mat_glass", SPEC, [(21.4, 14.6), (21.4, 17.2)], 108))

    # Asymmetric 5-level North/South vs 3-level East/West Upper Bowl
    meshes.append(build_chamfered_riser_bowl("Wankhede_UpperBowl", SPEC, "upper", 17.0, 108))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # 25m Cantilevered Pillar-Free Coastal Roof (tracks the taller N/S & lower E/W stands)
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def coastal_cantilever(theta: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.1 + math.cos(2.0 * theta) * 2.1

    meshes.append(build_oval_loft("Wankhede_CantileverRoof", "mat_ptfe", SPEC, roof_prof, 120, coastal_cantilever, u_repeat=36.0))

    # Exterior Steel Truss Columns + Garware Pavilion Facade
    steel = ArchMesh("Wankhede_TrussColumns", "mat_steel")
    for i in range(30):
        th = (i / 30) * math.tau
        cx, _, cz = oval_pt(SPEC, rr1 + 1.2, th, 0.0)
        h = ry1 + math.cos(2.0 * th) * 2.1 + 8.0
        steel.add_cylinder_y(cx, -8.0, cz, 0.8, 0.6, h, 8)
    # Garware Pavilion North Members Block (set cleanly behind Club Deck)
    steel.add_box(0.0, 16.5, -(SPEC["semiMajorZ"] + 23.6), 34.0, 6.2, 4.4)
    meshes.append(steel)

    # 4 Tall Corner Floodlight Towers
    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
