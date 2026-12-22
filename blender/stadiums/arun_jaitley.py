"""Arun Jaitley Stadium (Feroz Shah Kotla, New Delhi) — 41,842 Capacity Cantilevered Bowl."""

from __future__ import annotations

import math
from typing import Any

from blender.common_arch import (
    ArchMesh,
    build_aisles_and_balustrades,
    build_arc_canopy,
    build_boomerang_towers,
    build_chamfered_riser_bowl,
    build_oval_loft,
    build_playing_field_kit,
    oval_pt,
)

SPEC: dict[str, Any] = {
    "slug": "arun-jaitley-stadium",
    "venueId": "arun-jaitley-stadium-delhi",
    "name": "Arun Jaitley Stadium",
    "city": "New Delhi",
    "semiMinorX": 62.0,
    "semiMajorZ": 66.0,
    "boundaryX": 58.0,
    "boundaryZ": 62.0,
    "podiumH": 8.5,
    "lowerR": (3.0, 19.5),
    "lowerY": (1.4, 10.6),
    "lowerRows": 9,
    "clubR": (17.5, 20.5),
    "clubY": (12.6, 14.0),
    "upperR": (22.0, 41.5),
    "upperY": (18.0, 32.2),
    "upperRows": 10,
    "roofR": (19.0, 43.0),
    "roofY": (35.0, 37.8),
    "roofStyle": "arun-jaitley-cantilever",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 36,
    "openCorners": [],
    "ends": {"north": "Stadium End", "south": "Pavilion End"},
    "scoreboardAngles": [125, 305],
    "stands": [
        ("gautam-gambhir-stand", "Gautam Gambhir Stand", "GG", -22.5, 22.5, 1.3),
        ("north-east-gallery", "North-East Gallery", "NE", 22.5, 67.5, 1.15),
        ("east-stand", "East Stand", "ES", 67.5, 112.5, 1.25),
        ("south-east-stand", "South-East Stand", "SE", 112.5, 157.5, 1.1),
        ("virat-kohli-pavilion", "Virat Kohli Pavilion", "VK", 157.5, 202.5, 1.45),
        ("old-club-house", "Old Club House", "OC", 202.5, 247.5, 1.35),
        ("west-stand", "West Stand", "WS", 247.5, 292.5, 1.2),
        ("north-west-stand", "North-West Stand", "NW", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Kotla_LowerBowl", SPEC, "lower", 0.0, 104))

    corp_prof = [(17.0, 11.8), (17.0, 12.6), (20.8, 14.3), (25.2, 14.3), (25.2, 17.2), (21.6, 17.2)]
    meshes.append(build_oval_loft("Kotla_HospitalityRing", "mat_dark_steel", SPEC, corp_prof, 104))
    meshes.append(build_oval_loft("Kotla_HospitalityGlass", "mat_glass", SPEC, [(21.0, 14.3), (21.0, 17.0)], 104))

    meshes.append(build_chamfered_riser_bowl("Kotla_UpperBowl", SPEC, "upper", 16.8, 104))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Stacked cantilevered East & West metal canopies + South Virat Kohli Pavilion canopy
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def flat_camber(_th: float, v: float) -> float:
        return math.sin(v * math.pi) * 0.9

    meshes.append(build_arc_canopy("Kotla_RoofEast", "mat_metal_roof", SPEC, roof_prof, 48, 132, 32, flat_camber))
    meshes.append(build_arc_canopy("Kotla_RoofWest", "mat_metal_roof", SPEC, roof_prof, 228, 312, 32, flat_camber))
    meshes.append(build_arc_canopy("Kotla_RoofPavilion", "mat_metal_roof", SPEC, roof_prof, 152, 208, 24, flat_camber))

    steel = ArchMesh("Kotla_SteelColumns", "mat_steel")
    for deg in list(range(48, 133, 14)) + list(range(228, 313, 14)) + list(range(152, 209, 14)):
        th = math.radians(deg)
        cx, _, cz = oval_pt(SPEC, rr1 + 1.0, th, 0.0)
        steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.78, 0.56, ry1 + SPEC["podiumH"], 8)
    # Iconic steep Virat Kohli Pavilion block
    steel.add_box(0.0, 20.0, SPEC["semiMajorZ"] + 34.0, 32.0, 12.0, 6.0)
    meshes.append(steel)

    # Signature inward-canted boomerang floodlight towers
    meshes.extend(build_boomerang_towers(SPEC))
    return meshes
