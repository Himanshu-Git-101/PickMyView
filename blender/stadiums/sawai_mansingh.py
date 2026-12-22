"""Sawai Mansingh Stadium (Jaipur) — Pink City Heritage Open-Air Bowl."""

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
    "slug": "sawai-mansingh-stadium",
    "venueId": "sawai-mansingh-stadium-jaipur",
    "name": "Sawai Mansingh Stadium",
    "city": "Jaipur",
    "semiMinorX": 67.0,
    "semiMajorZ": 71.0,
    "boundaryX": 62.5,
    "boundaryZ": 66.5,
    "podiumH": 7.5,
    "lowerR": (3.2, 20.5),
    "lowerY": (1.4, 10.6),
    "lowerRows": 9,
    "clubR": (18.5, 21.0),
    "clubY": (12.4, 13.8),
    "upperR": (22.5, 39.5),
    "upperY": (17.2, 29.8),
    "upperRows": 9,
    "roofR": (19.5, 41.5),
    "roofY": (32.5, 35.0),
    "roofStyle": "sawai-mansingh-open",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 32,
    "openCorners": [],
    "ends": {"north": "City End", "south": "Pavilion End"},
    "scoreboardAngles": [125, 305],
    "stands": [
        ("north-pavilion-sms", "North Pavilion", "NP", -22.5, 22.5, 1.35),
        ("north-east-stand-sms", "North-East Stand", "NE", 22.5, 67.5, 1.15),
        ("east-stand-sms", "East Stand", "ES", 67.5, 112.5, 1.2),
        ("south-east-stand-sms", "South-East Stand", "SE", 112.5, 157.5, 1.15),
        ("south-pavilion-sms", "South Pavilion", "SP", 157.5, 202.5, 1.45),
        ("south-west-stand-sms", "South-West Stand", "SW", 202.5, 247.5, 1.15),
        ("west-stand-sms", "West Stand", "WS", 247.5, 292.5, 1.2),
        ("north-west-stand-sms", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("SMS_LowerBowl", SPEC, "lower", 0.0, 100))

    corp_prof = [(18.0, 11.6), (18.0, 12.4), (21.5, 14.0), (25.2, 14.0), (25.2, 16.8), (22.0, 16.8)]
    meshes.append(build_oval_loft("SMS_HospitalityRing", "mat_dark_steel", SPEC, corp_prof, 100))
    meshes.append(build_oval_loft("SMS_HospitalityGlass", "mat_glass", SPEC, [(21.7, 14.0), (21.7, 16.6)], 100))

    meshes.append(build_chamfered_riser_bowl("SMS_UpperBowl", SPEC, "upper", 16.4, 100))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Open-air Jaipur heritage bowl with twin covered North & South pavilions only
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    pav_prof = [(rr0 + (i / 4) * (rr1 - rr0), ry0 + (i / 4) * (ry1 - ry0)) for i in range(5)]

    def heritage_crown(_th: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.1

    meshes.append(build_arc_canopy("SMS_NorthPavRoof", "mat_metal_roof", SPEC, pav_prof, -32, 32, 26, heritage_crown))
    meshes.append(build_arc_canopy("SMS_SouthPavRoof", "mat_metal_roof", SPEC, pav_prof, 148, 212, 26, heritage_crown))

    steel = ArchMesh("SMS_PavilionColumns", "mat_steel")
    for deg in list(range(-30, 31, 12)) + list(range(150, 211, 12)):
        th = math.radians(deg)
        cx, _, cz = oval_pt(SPEC, rr1 + 1.0, th, 0.0)
        steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.78, 0.56, ry1 + SPEC["podiumH"], 8)
    # Pink City heritage arcade parapet fascia behind South Pavilion
    steel.add_box(0.0, 18.0, SPEC["semiMajorZ"] + 36.0, 36.0, 10.0, 4.8)
    meshes.append(steel)

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
