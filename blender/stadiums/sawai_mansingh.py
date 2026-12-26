"""Sawai Mansingh Stadium (Jaipur) — Intimate Open-Air Pink City Bowl & Heritage Pavilions."""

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
    "slug": "sawai-mansingh-stadium",
    "venueId": "sawai-mansingh-stadium-jaipur",
    "name": "Sawai Mansingh Stadium",
    "city": "Jaipur",
    "semiMinorX": 68.0,
    "semiMajorZ": 73.0,
    "boundaryX": 63.5,
    "boundaryZ": 68.5,
    "podiumH": 7.0,
    "lowerR": (3.2, 19.5),
    "lowerY": (1.4, 9.8),
    "lowerRows": 9,
    "clubR": (17.9, 20.3),
    "clubY": (13.8, 15.1),
    "upperR": (22.5, 37.5),
    "upperY": (19.1, 28.7),
    "upperRows": 7,
    "roofR": (19.0, 39.5),
    "roofY": (33.2, 35.9),
    "roofStyle": "sawai-mansingh-open",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 32,
    "openCorners": [],
    "ends": {"north": "Van Vihar Colony End", "south": "Garh Ganesh Temple End"},
    "scoreboardAngles": [125, 305],
    "stands": [
        ("north-pavilion-sms", "North RCA Pavilion", "NP", -22.5, 22.5, 1.35),
        ("north-east-stand-sms", "North-East Stand", "NE", 22.5, 67.5, 1.15),
        ("east-stand-sms", "East Stand", "ES", 67.5, 112.5, 1.15),
        ("south-east-stand-sms", "South-East Stand", "SE", 112.5, 157.5, 1.1),
        ("south-pavilion-sms", "South Pavilion (Shane Warne Gallery)", "SP", 157.5, 202.5, 1.45),
        ("south-west-stand-sms", "South-West Stand", "SW", 202.5, 247.5, 1.1),
        ("west-stand-sms", "West Stand", "WS", 247.5, 292.5, 1.15),
        ("north-west-stand-sms", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("SMS_LowerBowl", SPEC, "lower", 0.0, 100))

    meshes.extend(build_corporate_ring_and_glass("SMS_HospitalityRing", "SMS_HospitalityGlass", SPEC, 100))

    # Low-slung open East/West wings with taller North & South heritage pavilions
    meshes.append(build_chamfered_riser_bowl("SMS_UpperBowl", SPEC, "upper", 18.2, 100))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Expanded Rajasthani heritage canopies (North/South) + 2025-renovated East & West shade canopies
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    pav_prof = [(rr0 + (i / 4) * (rr1 - rr0), ry0 + (i / 4) * (ry1 - ry0)) for i in range(5)]
    ew_prof = [(rr0 + 2.0 + (i / 4) * (rr1 - rr0 - 2.0), ry0 - 3.2 + (i / 4) * (ry1 - ry0)) for i in range(5)]

    def heritage_crown(_th: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.15

    meshes.append(build_arc_canopy("SMS_NorthPavRoof", "mat_metal_roof", SPEC, pav_prof, -36, 36, 26, heritage_crown))
    meshes.append(build_arc_canopy("SMS_SouthPavRoof", "mat_metal_roof", SPEC, pav_prof, 144, 216, 26, heritage_crown))
    meshes.append(build_arc_canopy("SMS_EastRoof", "mat_metal_roof", SPEC, ew_prof, 64, 116, 22, heritage_crown))
    meshes.append(build_arc_canopy("SMS_WestRoof", "mat_metal_roof", SPEC, ew_prof, 244, 296, 22, heritage_crown))

    # Curved bowl-integrated Pink-Sandstone Heritage Pavilions with Rajput Chhatri domes inside wall & below canopy
    meshes.extend(build_integrated_pavilion_bay(
        "SMS_SandstonePink_S", SPEC, 180.0, 12.0, "mat_clubhouse_stone",
        with_trim_name="SMS_S_PagodaTrim", trim_dome_count=3, trim_dome_name="SMS_S_ChhatriDome",
    ))
    meshes.extend(build_integrated_pavilion_bay(
        "SMS_SandstonePink_N", SPEC, 0.0, 11.5, "mat_clubhouse_stone",
        with_trim_name="SMS_N_PagodaTrim", trim_dome_count=3, trim_dome_name="SMS_N_ChhatriDome",
    ))

    steel = ArchMesh("SMS_PavilionColumns", "mat_steel")
    for deg in list(range(-34, 35, 13)) + list(range(146, 215, 13)) + list(range(66, 115, 16)) + list(range(246, 295, 16)):
        th = math.radians(deg)
        cx, _, cz = oval_pt(SPEC, rr1 + 0.9, th, 0.0)
        steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.72, 0.52, ry1 + SPEC["podiumH"], 8)
    meshes.append(steel)

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
