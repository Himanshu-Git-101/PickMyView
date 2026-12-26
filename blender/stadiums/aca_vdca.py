"""Dr. Y.S.R. ACA-VDCA Cricket Stadium (Visakhapatnam) — Open-Top Bowl & Eastern Ghats Hills."""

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
)

SPEC: dict[str, Any] = {
    "slug": "aca-vdca-stadium",
    "venueId": "aca-vdca-stadium-visakhapatnam",
    "name": "Dr. Y.S.R. ACA-VDCA Stadium",
    "city": "Visakhapatnam",
    "semiMinorX": 66.0,
    "semiMajorZ": 71.0,
    "boundaryX": 61.5,
    "boundaryZ": 66.5,
    "podiumH": 8.0,
    "lowerR": (3.2, 20.0),
    "lowerY": (1.4, 10.4),
    "lowerRows": 9,
    "clubR": (18.4, 20.8),
    "clubY": (14.4, 15.7),
    "upperR": (23.0, 39.5),
    "upperY": (19.7, 32.5),
    "upperRows": 9,
    "roofR": (19.5, 41.2),
    "roofY": (37.0, 39.2),
    "roofStyle": "aca-vdca-coastal-open",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 32,
    "openCorners": [],
    "ends": {"north": "Vizzy End", "south": "DV Subba Rao End"},
    "scoreboardAngles": [135, 315],
    "stands": [
        ("north-pavilion-vizag", "North Stand (Vizzy End)", "NP", -22.5, 22.5, 1.4),
        ("mithali-raj-stand-vizag", "Mithali Raj Stand (Blocks A & B)", "AB", 22.5, 67.5, 1.2),
        ("east-stand-vizag", "East Stand (Blocks C & D)", "CD", 67.5, 112.5, 1.15),
        ("south-east-stand-vizag", "South-East Stand (Blocks E & F)", "EF", 112.5, 157.5, 1.1),
        ("south-pavilion-vizag", "South Pavilion (DV Subba Rao End)", "SP", 157.5, 202.5, 1.4),
        ("ravi-shastri-stand-vizag", "Ravi Shastri Stand (Blocks I & J)", "IJ", 202.5, 247.5, 1.15),
        ("west-stand-vizag", "West Stand (Blocks K & L)", "KL", 247.5, 292.5, 1.2),
        ("north-west-stand-vizag", "North-West Stand (Blocks M & N)", "MN", 292.5, 337.5, 1.15),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Vizag_LowerBowl", SPEC, "lower", 0.0, 100))

    meshes.extend(build_corporate_ring_and_glass("Vizag_HospitalityRing", "Vizag_HospitalityGlass", SPEC, 100))

    # Post-Hudhud authentically open-top pillar-less 2-tier coastal bowl facing the Eastern Ghats
    meshes.append(build_chamfered_riser_bowl("Vizag_UpperBowl", SPEC, "upper", 18.8, 100))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # 2025-renovated coastal canopies across N/S/E/W stands leaving diagonal corners open to Eastern Ghats
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    canopy_prof = [(rr0 + (i / 4) * (rr1 - rr0), ry0 + (i / 4) * (ry1 - ry0)) for i in range(5)]

    def coastal_arch(_th: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.15

    meshes.append(build_arc_canopy("Vizag_NorthCanopy", "mat_ptfe", SPEC, canopy_prof, -38, 38, 24, coastal_arch))
    meshes.append(build_arc_canopy("Vizag_SouthCanopy", "mat_ptfe", SPEC, canopy_prof, 142, 218, 24, coastal_arch))
    meshes.append(build_arc_canopy("Vizag_EastCanopy", "mat_ptfe", SPEC, canopy_prof, 66, 114, 20, coastal_arch))
    meshes.append(build_arc_canopy("Vizag_WestCanopy", "mat_ptfe", SPEC, canopy_prof, 246, 294, 20, coastal_arch))

    # Curved bowl-integrated Vizag Coastal Twin-Arch North & South Pavilions — zero exterior boxes
    meshes.extend(build_integrated_pavilion_bay("Vizag_N", SPEC, 0.0, 11.5, "mat_concrete", with_trim_name="Vizag_N_PagodaTrim"))
    meshes.extend(build_integrated_pavilion_bay("Vizag_S", SPEC, 180.0, 11.5, "mat_concrete", with_trim_name="Vizag_S_PagodaTrim"))

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
