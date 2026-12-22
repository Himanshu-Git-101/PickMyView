"""HPCA Stadium (Dharamsala) — Open-Air Himalayan Bowl with Iconic 3-Gable Pagoda Pavilion."""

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
)

SPEC: dict[str, Any] = {
    "slug": "hpca-stadium",
    "venueId": "hpca-stadium-dharamsala",
    "name": "HPCA Stadium",
    "city": "Dharamsala",
    "semiMinorX": 64.0,
    "semiMajorZ": 68.0,
    "boundaryX": 59.5,
    "boundaryZ": 63.5,
    "podiumH": 6.5,
    "lowerR": (3.0, 19.5),
    "lowerY": (1.2, 9.8),
    "lowerRows": 9,
    "clubR": (17.5, 20.0),
    "clubY": (11.6, 12.8),
    "upperR": (21.5, 36.5),
    "upperY": (15.5, 25.0),
    "upperRows": 8,
    "roofR": (18.5, 38.0),
    "roofY": (27.5, 29.8),
    "roofStyle": "hpca-himachali-pagoda",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 24,
    "openCorners": [],
    "ends": {"north": "River End", "south": "College End"},
    "scoreboardAngles": [135, 315],
    "stands": [
        ("clubhouse-pavilion-hpca", "Clubhouse Pavilion", "CP", -22.5, 22.5, 1.5),
        ("north-east-stand-hpca", "North-East Stand", "NE", 22.5, 67.5, 1.2),
        ("east-stand-hpca", "East Stand", "ES", 67.5, 112.5, 1.25),
        ("south-east-stand-hpca", "South-East Stand", "SE", 112.5, 157.5, 1.1),
        ("south-stand-hpca", "South Stand", "SS", 157.5, 202.5, 1.2),
        ("south-west-stand-hpca", "South-West Stand", "SW", 202.5, 247.5, 1.1),
        ("west-stand-hpca", "West Stand", "WS", 247.5, 292.5, 1.25),
        ("north-west-stand-hpca", "North-West Stand", "NW", 292.5, 337.5, 1.2),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("HPCA_LowerBowl", SPEC, "lower", 0.0, 96))

    corp_prof = [(17.0, 10.8), (17.0, 11.6), (20.2, 13.0), (23.8, 13.0), (23.8, 15.2), (20.8, 15.2)]
    meshes.append(build_oval_loft("HPCA_HospitalityRing", "mat_dark_steel", SPEC, corp_prof, 96))
    meshes.append(build_oval_loft("HPCA_HospitalityGlass", "mat_glass", SPEC, [(20.4, 13.0), (20.4, 15.0)], 96))

    # Open-air compact upper bowl framing the Dhauladhar mountain horizon!
    meshes.append(build_chamfered_riser_bowl("HPCA_UpperBowl", SPEC, "upper", 14.8, 96))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Signature North Tibetan / Himachali 3-Gable Pagoda Clubhouse Pavilion set cleanly behind upper bowl crest
    pz_base = -(SPEC["semiMajorZ"] + 39.5)
    steel = ArchMesh("HPCA_PavilionStructure", "mat_steel")
    pagoda_roof = ArchMesh("HPCA_PagodaRoof", "mat_ptfe")
    pagoda_trim = ArchMesh("HPCA_PagodaTrim", "mat_nosing")

    # Main masonry pavilion podium behind North stand
    steel.add_box(0.0, 16.5, pz_base, 40.0, 13.0, 9.5)
    # 3 tiered sloping Pagoda roofs (center gable taller than flanking wings)
    for gx, gw, gy, gh in ((-13.0, 13.5, 24.5, 2.2), (0.0, 19.0, 26.8, 3.0), (13.0, 13.5, 24.5, 2.2)):
        # Lower eave slab
        pagoda_roof.add_box(gx, gy, pz_base, gw + 2.8, 1.0, 12.2)
        # Upper stepped tier
        pagoda_roof.add_box(gx, gy + gh * 0.65, pz_base, gw * 0.72, 1.2, 8.6)
        # Apex crest
        pagoda_roof.add_box(gx, gy + gh * 1.2, pz_base, gw * 0.42, 1.0, 5.2)
        # Gold-brass upturned eaves & ridge trims
        pagoda_trim.add_box(gx, gy + 0.55, pz_base + 6.1, gw + 3.0, 0.35, 0.45)
        pagoda_trim.add_box(gx, gy + 0.55, pz_base - 6.1, gw + 3.0, 0.35, 0.45)
        pagoda_trim.add_box(gx, gy + gh * 1.2 + 0.6, pz_base, gw * 0.45, 0.45, 0.55)

    meshes.extend([steel, pagoda_roof, pagoda_trim])

    # 4 corner floodlight masts (no 360° roof!)
    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
