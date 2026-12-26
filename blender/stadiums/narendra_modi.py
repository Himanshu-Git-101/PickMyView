"""Narendra Modi Stadium (Motera, Ahmedabad) — 132,000 Capacity Benchmark."""

from __future__ import annotations

import math
from typing import Any

from blender.common_arch import (
    ArchMesh,
    build_aisles_and_balustrades,
    build_chamfered_riser_bowl,
    build_corporate_ring_and_glass,
    build_integrated_pavilion_bay,
    build_oval_loft,
    build_playing_field_kit,
    oval_pt,
)

SPEC: dict[str, Any] = {
    "slug": "narendra-modi-stadium",
    "venueId": "narendra-modi-stadium-ahmedabad",
    "name": "Narendra Modi Stadium",
    "city": "Ahmedabad",
    "semiMinorX": 70.0,
    "semiMajorZ": 80.0,
    "boundaryX": 65.0,
    "boundaryZ": 75.0,
    "podiumH": 12.0,
    "lowerR": (3.0, 25.2),
    "lowerY": (1.8, 13.4),
    "lowerRows": 11,
    "clubR": (23.6, 26.0),
    "clubY": (17.4, 18.7),
    "upperR": (28.2, 53.0),
    "upperY": (22.7, 43.5),
    "upperRows": 11,
    "roofR": (26.0, 56.0),
    "roofY": (48.0, 51.0),
    "roofStyle": "ptfe-pleated-ring",
    "floodlightStyle": "roof-ring-360",
    "corporateBoxes": 76,
    "ends": {"north": "Adani Pavilion End", "south": "Jio End"},
    "scoreboardAngles": [55, 235],
    "stands": [
        ("adani-pavilion-north", "Adani Pavilion End", "N", -22.5, 22.5, 1.45),
        ("north-east", "North-East Stand", "NE", 22.5, 67.5, 1.05),
        ("east-square", "East Stand (Square)", "E", 67.5, 112.5, 1.25),
        ("south-east", "South-East Stand", "SE", 112.5, 157.5, 1.0),
        ("jio-end-south", "Jio End", "S", 157.5, 202.5, 1.3),
        ("south-west", "South-West Stand", "SW", 202.5, 247.5, 1.0),
        ("west-square", "West Stand (Square)", "W", 247.5, 292.5, 1.25),
        ("north-west", "North-West Stand", "NW", 292.5, 337.5, 1.05),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Motera_LowerBowl", SPEC, "lower", 0.0, 128))

    # 76 Mid-tier Corporate Executive Box Ring & Overhang Slab (sightline-clear behind Club Row 2)
    meshes.extend(build_corporate_ring_and_glass("Motera_CorporateRing", "Motera_CorporateGlass", SPEC, 128))

    meshes.append(build_chamfered_riser_bowl("Motera_UpperBowl", SPEC, "upper", 21.8, 128))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # 12m Elevated Pedestrian Podium Skirt
    podium_prof = [(55.2, 43.9), (58.0, 43.9), (62.0, 1.0), (76.0, 0.4), (79.0, -12.0)]
    meshes.append(build_oval_loft("Motera_PodiumBase", "mat_concrete", SPEC, podium_prof, 112))

    # Curved bowl-integrated Adani Pavilion (0°) & South Presidential Gallery (180°) — zero exterior protrusion
    meshes.extend(build_integrated_pavilion_bay("Motera_N", SPEC, 0.0, 12.0, "mat_concrete"))
    meshes.extend(build_integrated_pavilion_bay("Motera_S", SPEC, 180.0, 12.0, "mat_concrete"))

    # Signature 30m Radial Pleated PTFE Fiberglass Canopy (48 pleated bays)
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 6) * (rr1 - rr0), ry0 + (i / 6) * (ry1 - ry0)) for i in range(7)]

    def ptfe_pleat(theta: float, v: float) -> float:
        return math.sin(v * math.pi) * 1.6 + math.cos(theta * 48) * (0.4 + 1.1 * math.sin(v * math.pi))

    meshes.append(build_oval_loft("Motera_PTFE_Canopy", "mat_ptfe", SPEC, roof_prof, 192, ptfe_pleat, u_repeat=48.0))

    # External Slanted Y-Columns + Outer Steel Compression Ring Beam (Zero Interior Columns)
    steel = ArchMesh("Motera_ExternalYColumns", "mat_steel")
    for i in range(48):
        th = (i / 48) * math.tau
        cx, _, cz = oval_pt(SPEC, rr1 + 1.4, th, 0.0)
        steel.add_cylinder_y(cx, -12.0, cz, 0.95, 0.72, 44.0, 8)
        tx, tz = math.cos(th) * 2.0, math.sin(th) * 2.0
        steel.add_cylinder_y(cx + tx, 30.0, cz + tz, 0.55, 0.45, 20.5, 6)
        steel.add_cylinder_y(cx - tx, 30.0, cz - tz, 0.55, 0.45, 20.5, 6)
    meshes.append(steel)
    meshes.append(
        build_oval_loft(
            "Motera_CompressionRing_Steel",
            "mat_steel",
            SPEC,
            [(rr1 + 0.8, ry1 - 0.8), (rr1 + 2.0, ry1 - 0.8), (rr1 + 2.0, ry1 + 0.9), (rr1 + 0.8, ry1 + 0.9)],
            96,
        )
    )

    # Continuous 360-degree Inner-Rim LED Floodlight Ring (NO corner towers)
    leds = ArchMesh("Motera_RoofRingLEDs", "mat_led_emissive")
    for i in range(96):
        th = (i / 96) * math.tau
        lx, ly, lz = oval_pt(SPEC, rr0 - 0.5, th, ry0 - 0.85)
        leds.add_box(lx, ly, lz, 2.8, 0.85, 0.45, math.atan2(-lx, -lz))
    meshes.append(leds)

    return meshes
