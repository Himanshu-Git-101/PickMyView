"""M. A. Chidambaram Stadium / Chepauk (Chennai) — Hopkins Linked-Arch Canopy & King-Post Masts."""

from __future__ import annotations

import math
from typing import Any

from blender.common_arch import (
    ArchMesh,
    build_aisles_and_balustrades,
    build_chamfered_riser_bowl,
    build_corporate_ring_and_glass,
    build_four_corner_towers,
    build_integrated_pavilion_bay,
    build_oval_loft,
    build_playing_field_kit,
    oval_pt,
)

SPEC: dict[str, Any] = {
    "slug": "ma-chidambaram-stadium",
    "venueId": "chepauk-stadium-chennai",
    "name": "M. A. Chidambaram Stadium",
    "city": "Chennai",
    "semiMinorX": 67.0,
    "semiMajorZ": 75.0,
    "boundaryX": 65.0,
    "boundaryZ": 68.5,
    "podiumH": 8.0,
    "lowerR": (2.6, 20.6),
    "lowerY": (1.6, 11.4),
    "lowerRows": 9,
    "clubR": (19.0, 21.4),
    "clubY": (15.4, 16.7),
    "upperR": (23.6, 42.5),
    "upperY": (20.7, 35.3),
    "upperRows": 9,
    "roofR": (20.0, 44.0),
    "roofY": (39.8, 42.8),
    "roofStyle": "chepauk-hopkins-arch",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 52,
    "ends": {"north": "Anna Pavilion End", "south": "V. Pattabhiraman Gate End"},
    "scoreboardAngles": [50, 230],
    "stands": [
        ("anna-pavilion", "Anna Pavilion", "AP", -22.5, 22.5, 1.4),
        ("stand-c-chepauk", "C Stand", "C", 22.5, 67.5, 1.05),
        ("stand-d-chepauk", "D Stand (Square)", "D", 67.5, 112.5, 1.25),
        ("stand-e-chepauk", "E Stand", "E", 112.5, 157.5, 1.0),
        ("pattabhiraman-end", "V. Pattabhiraman Gate (I Stand)", "I", 157.5, 202.5, 1.3),
        ("stand-j-chepauk", "J Stand", "J", 202.5, 247.5, 1.05),
        ("stand-k-chepauk", "K Stand (Square)", "K", 247.5, 292.5, 1.25),
        ("mcc-stand-chepauk", "MCC Stand", "MC", 292.5, 337.5, 1.35),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Chepauk_LowerBowl", SPEC, "lower", 0.0, 112))

    # AC Hospitality Box Band (sightline-clear behind Club Row 2)
    meshes.extend(build_corporate_ring_and_glass("Chepauk_ACBoxBand", "Chepauk_ACBoxGlass", SPEC, 112))

    # Upper Bowl with Lowered Western Stands for Coastal Sea-Breeze Airflow
    meshes.append(build_chamfered_riser_bowl("Chepauk_UpperBowl", SPEC, "upper", 19.8, 112))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Signature Hopkins-Designed Linked-Arch Translucent Roof Canopy
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 6) * (rr1 - rr0), ry0 + (i / 6) * (ry1 - ry0)) for i in range(7)]

    def hopkins_linked_arch(theta: float, v: float) -> float:
        west_dip = max(0.0, -math.sin(theta)) * 2.8
        arch_wave = abs(math.sin(theta * 5.0)) * (2.8 * math.sin(v * math.pi * 0.9) + 1.0)
        return math.sin(v * math.pi) * 2.0 + arch_wave - west_dip

    meshes.append(
        build_oval_loft(
            "Chepauk_HopkinsLinkedArchRoof",
            "mat_ptfe",
            SPEC,
            roof_prof,
            160,
            hopkins_linked_arch,
            u_repeat=24.0,
        )
    )

    # Signature Hopkins pointed steel king-post mast finials + radial cable struts + exterior piers
    steel = ArchMesh("Chepauk_HopkinsMasts_Steel", "mat_steel")
    for i in range(30):
        th = (i / 30) * math.tau
        cx, _, cz = oval_pt(SPEC, rr1 + 1.3, th, 0.0)
        west_dip = max(0.0, -math.sin(th)) * 2.8
        steel.add_cylinder_y(cx, -8.0, cz, 0.82, 0.62, ry1 - west_dip + 8.0, 8)
    for k in range(10):
        th = ((k + 0.5) / 10.0) * math.tau
        west_dip = max(0.0, -math.sin(th)) * 2.8
        mx, _, mz = oval_pt(SPEC, (rr0 + rr1) * 0.52, th, 0.0)
        steel.add_cylinder_y(mx, ry0 - west_dip, mz, 0.45, 0.14, 12.5, 8)
    meshes.append(steel)

    # Curved bowl-integrated Anna Pavilion (0°), Pattabhiraman (180°) & MCC (315°) — zero exterior boxes
    meshes.extend(build_integrated_pavilion_bay(
        "Chepauk_N", SPEC, 0.0, 11.0, "mat_clubhouse_stone",
        roof_cap_name="Chepauk_HeritageGreenRoof", roof_cap_mat="mat_dark_steel",
    ))
    meshes.extend(build_integrated_pavilion_bay("Chepauk_S", SPEC, 180.0, 10.0, "mat_clubhouse_stone"))
    meshes.extend(build_integrated_pavilion_bay("Chepauk_MCC", SPEC, 315.0, 10.0, "mat_clubhouse_stone"))

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
