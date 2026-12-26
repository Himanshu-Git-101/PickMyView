"""Arun Jaitley Stadium (Feroz Shah Kotla, New Delhi) — Stepped Multi-Deck Pavilions & Boomerang Towers."""

from __future__ import annotations

import math
from typing import Any

from blender.common_arch import (
    ArchMesh,
    build_aisles_and_balustrades,
    build_arc_canopy,
    build_boomerang_towers,
    build_chamfered_riser_bowl,
    build_corporate_ring_and_glass,
    build_integrated_pavilion_bay,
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
    "clubR": (17.9, 20.3),
    "clubY": (14.6, 15.9),
    "upperR": (22.5, 41.5),
    "upperY": (19.9, 34.1),
    "upperRows": 10,
    "roofR": (19.0, 43.0),
    "roofY": (38.6, 41.4),
    "roofStyle": "arun-jaitley-cantilever",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 36,
    "openCorners": [],
    "ends": {"north": "Stadium End", "south": "Pavilion End"},
    "scoreboardAngles": [125, 305],
    "stands": [
        ("gautam-gambhir-stand", "Gautam Gambhir Stand", "GG", -22.5, 22.5, 1.3),
        ("north-east-gallery", "Hill A Gallery", "HA", 22.5, 67.5, 1.15),
        ("east-stand-delhi", "Mohinder Amarnath Stand", "MA", 67.5, 112.5, 1.25),
        ("south-east-stand-delhi", "South-East Gallery", "SE", 112.5, 157.5, 1.1),
        ("virat-kohli-pavilion", "Virat Kohli Pavilion", "VK", 157.5, 202.5, 1.45),
        ("old-club-house-delhi", "Old Club House", "OC", 202.5, 247.5, 1.35),
        ("west-stand-delhi", "Bishan Singh Bedi Stand", "BB", 247.5, 292.5, 1.25),
        ("north-west-stand-delhi", "Hill B Gallery", "HB", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Kotla_LowerBowl", SPEC, "lower", 0.0, 104))

    meshes.extend(build_corporate_ring_and_glass("Kotla_HospitalityRing", "Kotla_HospitalityGlass", SPEC, 104))

    meshes.append(build_chamfered_riser_bowl("Kotla_UpperBowl", SPEC, "upper", 19.0, 104))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Stacked cantilevered East, West, North Gautam Gambhir & South Virat Kohli Pavilion canopies
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]

    def flat_camber(_th: float, v: float) -> float:
        return math.sin(v * math.pi) * 0.9

    meshes.append(build_arc_canopy("Kotla_RoofNorth", "mat_metal_roof", SPEC, roof_prof, -36, 36, 26, flat_camber))
    meshes.append(build_arc_canopy("Kotla_RoofEast", "mat_metal_roof", SPEC, roof_prof, 42, 136, 32, flat_camber))
    meshes.append(build_arc_canopy("Kotla_RoofWest", "mat_metal_roof", SPEC, roof_prof, 248, 318, 28, flat_camber))
    meshes.append(build_arc_canopy("Kotla_RoofPavilion", "mat_metal_roof", SPEC, roof_prof, 140, 248, 40, flat_camber))

    steel = ArchMesh("Kotla_SteelColumns", "mat_steel")
    for deg in list(range(-34, 35, 14)) + list(range(44, 135, 14)) + list(range(142, 247, 14)) + list(range(250, 317, 14)):
        th = math.radians(deg)
        cx, _, cz = oval_pt(SPEC, rr1 + 1.0, th, 0.0)
        steel.add_cylinder_y(cx, -SPEC["podiumH"], cz, 0.78, 0.56, ry1 + SPEC["podiumH"], 8)
    meshes.append(steel)

    # Curved bowl-integrated Gambhir (0°), Kohli (180°) & Old Club House (225°) — zero exterior boxes
    meshes.extend(build_integrated_pavilion_bay("Kotla_N", SPEC, 0.0, 11.0, "mat_concrete"))
    meshes.extend(build_integrated_pavilion_bay("Kotla_S", SPEC, 180.0, 12.0, "mat_concrete"))
    meshes.extend(build_integrated_pavilion_bay("Kotla_OC", SPEC, 225.0, 9.0, "mat_clubhouse_stone"))

    # Signature inward-canted boomerang floodlight towers
    meshes.extend(build_boomerang_towers(SPEC))
    return meshes
