"""BRSABV Ekana Cricket Stadium (Lucknow) — 50,000 Capacity Bowl & 6 Floodlight Masts."""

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
    "slug": "ekana-stadium",
    "venueId": "ekana-stadium-lucknow",
    "name": "Ekana Cricket Stadium",
    "city": "Lucknow",
    "semiMinorX": 73.0,
    "semiMajorZ": 78.0,
    "boundaryX": 68.0,
    "boundaryZ": 73.0,
    "podiumH": 10.0,
    "lowerR": (3.4, 21.5),
    "lowerY": (1.4, 11.2),
    "lowerRows": 10,
    "clubR": (19.5, 23.0),
    "clubY": (13.0, 14.5),
    "upperR": (24.0, 46.0),
    "upperY": (18.2, 34.0),
    "upperRows": 10,
    "roofR": (21.5, 48.0),
    "roofY": (37.5, 40.5),
    "roofStyle": "ekana-bowl-canopy",
    "floodlightStyle": "six-mast-towers",
    "corporateBoxes": 52,
    "openCorners": [],
    "ends": {"north": "Gomti End", "south": "Pavilion End"},
    "scoreboardAngles": [55, 235],
    "stands": [
        ("north-pavilion-ekana", "North Pavilion", "NP", -22.5, 22.5, 1.35),
        ("north-east-block", "North-East Stand", "NE", 22.5, 67.5, 1.15),
        ("east-stand-ekana", "East Stand", "ES", 67.5, 112.5, 1.25),
        ("south-east-block", "South-East Stand", "SE", 112.5, 157.5, 1.15),
        ("south-pavilion-ekana", "South Pavilion", "SP", 157.5, 202.5, 1.45),
        ("south-west-block", "South-West Stand", "SW", 202.5, 247.5, 1.15),
        ("west-stand-ekana", "West Stand", "WS", 247.5, 292.5, 1.25),
        ("north-west-block", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Ekana_LowerBowl", SPEC, "lower", 0.0, 112))

    corp_prof = [(19.0, 12.2), (19.0, 13.0), (23.0, 14.8), (27.5, 14.8), (27.5, 17.8), (23.5, 17.8)]
    meshes.append(build_oval_loft("Ekana_CorporateRing", "mat_dark_steel", SPEC, corp_prof, 112))
    meshes.append(build_oval_loft("Ekana_CorporateGlass", "mat_glass", SPEC, [(23.2, 14.8), (23.2, 17.5)], 112))

    meshes.append(build_chamfered_riser_bowl("Ekana_UpperBowl", SPEC, "upper", 17.4, 112))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Full 360° gently undulating Lucknow curved canopy
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def ekana_wave(theta: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.45 + math.cos(2.0 * theta) * 1.1

    meshes.append(build_oval_loft("Ekana_CanopyRoof", "mat_ptfe", SPEC, roof_prof, 120, ekana_wave, u_repeat=32.0))

    steel = ArchMesh("Ekana_SteelColumns", "mat_steel")
    for i in range(36):
        th = (i / 36) * math.tau
        cx, _, cz = oval_pt(SPEC, rr1 + 1.2, th, 0.0)
        h = ry1 + math.cos(2.0 * th) * 1.1 + SPEC["podiumH"]
        steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.82, 0.58, h, 8)
    meshes.append(steel)

    # Signature 6 tall floodlight masts
    meshes.extend(build_six_mast_towers(SPEC))
    return meshes
