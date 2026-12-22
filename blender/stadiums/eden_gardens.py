"""Eden Gardens (Kolkata) — 68,000 Capacity Three-Tier Cauldron & B.C. Roy Club House."""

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
    "slug": "eden-gardens",
    "venueId": "eden-gardens-kolkata",
    "name": "Eden Gardens",
    "city": "Kolkata",
    "semiMinorX": 68.0,
    "semiMajorZ": 79.0,
    "boundaryX": 65.0,
    "boundaryZ": 76.0,
    "podiumH": 9.0,
    "lowerR": (2.8, 22.5),
    "lowerY": (1.7, 12.2),
    "lowerRows": 10,
    "clubR": (20.0, 22.4),
    "clubY": (14.4, 15.6),
    "upperR": (24.8, 46.8),
    "upperY": (20.0, 37.4),
    "upperRows": 10,
    "roofR": (22.0, 48.0),
    "roofY": (40.5, 43.5),
    "roofStyle": "eden-cantilever-cauldron",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 56,
    "hasClubHouseWest": True,
    "ends": {"north": "High Court End", "south": "Pavilion End"},
    "scoreboardAngles": [45, 225],
    "stands": [
        ("high-court-end", "Jagmohan Dalmiya Stand (Block B)", "B", -22.5, 22.5, 1.25),
        ("block-c-eden", "Block C Stand", "C", 22.5, 67.5, 1.0),
        ("sourav-ganguly-stand", "Sourav Ganguly Stand (Block D)", "D", 67.5, 112.5, 1.3),
        ("block-f-eden", "Jhulan Goswami Stand (Block F)", "F", 112.5, 157.5, 1.05),
        ("pankaj-roy-stand", "Pankaj Roy Stand (Block G)", "G", 157.5, 202.5, 1.25),
        ("sw-eden", "Block H Stand", "H", 202.5, 247.5, 1.0),
        ("bc-roy-clubhouse", "B.C. Roy Club House", "CH", 247.5, 292.5, 1.45),
        ("nw-eden", "Block L Stand", "L", 292.5, 337.5, 1.05),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Eden_LowerCauldron", SPEC, "lower", 0.0, 120))

    corp_prof = [(19.4, 13.4), (19.4, 14.2), (23.6, 16.0), (28.5, 16.0), (28.5, 19.2), (24.2, 19.2)]
    meshes.append(build_oval_loft("Eden_MidTierRing", "mat_dark_steel", SPEC, corp_prof, 120))
    meshes.append(build_oval_loft("Eden_MidTierGlass", "mat_glass", SPEC, [(23.8, 16.0), (23.8, 19.0)], 120))

    meshes.append(build_chamfered_riser_bowl("Eden_UpperCauldron", SPEC, "upper", 18.8, 120))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Deep Metal-Clad Cantilevered Cauldron Roof
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 6) * (rr1 - rr0), ry0 + (i / 6) * (ry1 - ry0)) for i in range(7)]
    meshes.append(
        build_oval_loft(
            "Eden_CantileverRoof",
            "mat_steel",
            SPEC,
            roof_prof,
            128,
            lambda th, v: math.sin(v * math.pi) * 1.25,
            u_repeat=40.0,
        )
    )

    # Iconic Western B.C. Roy Club House (Heritage Stone Facade + Glass Members Gallery, set cleanly behind Club Deck)
    clubhouse = ArchMesh("Eden_BCRoyClubHouse", "mat_clubhouse_stone")
    clubhouse.add_box(-(SPEC["semiMinorX"] + 26.4), 19.2, 0.0, 5.8, 8.8, 44.0)
    meshes.append(clubhouse)

    club_glass = ArchMesh("Eden_BCRoyClubHouseGlass", "mat_glass")
    club_glass.add_box(-(SPEC["semiMinorX"] + 23.4), 19.4, 0.0, 0.35, 5.2, 38.0)
    meshes.append(club_glass)

    # Exterior Cauldron Columns
    steel = ArchMesh("Eden_ExteriorColumns", "mat_steel")
    for i in range(40):
        th = (i / 40) * math.tau
        cx, _, cz = oval_pt(SPEC, rr1 + 1.3, th, 0.0)
        steel.add_cylinder_y(cx, -9.0, cz, 0.88, 0.68, ry1 + 9.0, 8)
    meshes.append(steel)

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
