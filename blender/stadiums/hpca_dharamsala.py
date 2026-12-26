"""HPCA Stadium (Dharamsala) — Tibetan/Himachali Temple-Pagoda Clubhouse Inside North Bay & VIP Canopies."""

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
    "slug": "hpca-stadium",
    "venueId": "hpca-stadium-dharamsala",
    "name": "HPCA Stadium",
    "city": "Dharamsala",
    "semiMinorX": 64.0,
    "semiMajorZ": 68.0,
    "boundaryX": 59.5,
    "boundaryZ": 63.5,
    "podiumH": 6.0,
    "lowerR": (3.0, 18.8),
    "lowerY": (1.1, 8.4),
    "lowerRows": 8,
    "clubR": (17.2, 19.6),
    "clubY": (12.4, 13.7),
    "upperR": (21.8, 34.5),
    "upperY": (17.7, 24.5),
    "upperRows": 6,
    "roofR": (18.5, 36.0),
    "roofY": (29.0, 31.0),
    "roofStyle": "hpca-himachali-pagoda",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 24,
    "openCorners": [],
    "ends": {"north": "River End", "south": "College End"},
    "scoreboardAngles": [135, 315],
    "stands": [
        ("clubhouse-pavilion-hpca", "Clubhouse Pagoda Pavilion", "CP", -22.5, 22.5, 1.5),
        ("north-east-stand-hpca", "Dhauladhar VIP Stand", "NE", 22.5, 67.5, 1.25),
        ("east-stand-hpca", "East Stand 1 & 2", "E1", 67.5, 112.5, 1.25),
        ("south-east-stand-hpca", "East Stand 3", "E3", 112.5, 157.5, 1.1),
        ("south-stand-hpca", "South Stand (College End)", "SS", 157.5, 202.5, 1.25),
        ("south-west-stand-hpca", "West Stand 3", "W3", 202.5, 247.5, 1.1),
        ("west-stand-hpca", "West Stand 1 & 2", "W1", 247.5, 292.5, 1.25),
        ("north-west-stand-hpca", "North-West Stand", "NW", 292.5, 337.5, 1.2),
    ],
}


def _add_pagoda_roof(
    roof_mesh: ArchMesh,
    trim_mesh: ArchMesh,
    cx: float,
    cy: float,
    cz: float,
    width: float,
    depth: float,
    tiers: int = 3,
    rot_y: float = 0.0,
):
    """Multi-tiered upturned Himachali/Tibetan crimson pagoda roof with golden eaves & kalash finial."""
    ca, sa = math.cos(rot_y), math.sin(rot_y)
    cur_y = cy
    for t in range(tiers):
        scale = 1.0 - t * 0.25
        w = width * scale + 2.8
        d = depth * scale + 2.4
        h = 1.15 - t * 0.1
        roof_mesh.add_box(cx, cur_y, cz, w, h, d, rot_y)
        # Golden fascia eaves along front & back edges
        hd = d * 0.5
        trim_mesh.add_box(cx + sa * hd, cur_y + h * 0.22, cz + ca * hd, w + 0.4, 0.26, 0.38, rot_y)
        trim_mesh.add_box(cx - sa * hd, cur_y + h * 0.22, cz - ca * hd, w + 0.4, 0.26, 0.38, rot_y)
        # Upturned corner golden ornaments
        hw = w * 0.5
        for sx in (-1.0, 1.0):
            for sz in (-1.0, 1.0):
                lx, lz = sx * hw, sz * hd
                ox = cx + lx * ca + lz * sa
                oz = cz - lx * sa + lz * ca
                trim_mesh.add_box(ox, cur_y + h * 0.55, oz, 0.55, 0.55, 0.55, rot_y)
        cur_y += 1.45

    # Golden kalash temple spire finial at crown
    trim_mesh.add_cylinder_y(cx, cur_y - 0.15, cz, 0.85, 0.38, 1.35, 8)
    trim_mesh.add_cylinder_y(cx, cur_y + 1.1, cz, 0.42, 0.12, 1.45, 8)


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("HPCA_LowerBowl", SPEC, "lower", 0.0, 96))

    meshes.extend(build_corporate_ring_and_glass("HPCA_HospitalityRing", "HPCA_HospitalityGlass", SPEC, 96))

    # Authentic low-slung open alpine bowl (~21,200 cap) letting Dhauladhar snow peaks dominate
    meshes.append(build_chamfered_riser_bowl("HPCA_UpperBowl", SPEC, "upper", 16.8, 96))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Iconic Tibetan/Himachali Temple-Pagoda Clubhouse inside the carved ±15.5° North Club/Upper bay!
    # Positioned strictly behind ALL 8 Lower Bowl rows (r >= 20.5m > lowerR[1]=18.8m).
    pz_front = -(SPEC["semiMajorZ"] + 21.0)
    pz_mid = -(SPEC["semiMajorZ"] + 28.0)
    pz_rear = -(SPEC["semiMajorZ"] + 33.0)

    mon_white = ArchMesh("HPCA_MonasteryWhite", "mat_clubhouse_stone")
    crimson_pillars = ArchMesh("HPCA_CrimsonPillar", "mat_ptfe")
    pagoda_roof = ArchMesh("HPCA_PagodaRoof", "mat_ptfe")
    pagoda_trim = ArchMesh("HPCA_PagodaTrim", "mat_nosing")
    bal_glass = ArchMesh("HPCA_BalconyGlass", "mat_glass")

    # Stepped white/ochre Tibetan monastery clubhouse base hall
    mon_white.add_box(0.0, 16.8, pz_mid, 27.6, 8.8, 13.8)
    # Upper central temple sanctuary tower
    mon_white.add_box(0.0, 24.0, pz_rear + 1.5, 16.0, 6.2, 10.6)
    # Flanking East & West wing pavilions
    mon_white.add_box(-10.8, 22.0, pz_rear + 2.5, 8.4, 4.4, 9.6)
    mon_white.add_box(10.8, 22.0, pz_rear + 2.5, 8.4, 4.4, 9.6)

    # Golden monastery frieze bands wrapping the pitch-facing clubhouse facade
    pagoda_trim.add_box(0.0, 21.1, pz_front + 0.35, 28.2, 0.55, 0.9)
    pagoda_trim.add_box(0.0, 15.8, pz_front + 0.2, 28.0, 0.45, 0.8)

    # 8 carved crimson temple colonnade pillars along the front balconies
    for i in range(8):
        px = -11.6 + i * (23.2 / 7.0)
        crimson_pillars.add_cylinder_y(px, 12.2, pz_front + 0.65, 0.4, 0.36, 9.0, 8)
    for i in range(6):
        px = -6.5 + i * 2.6
        crimson_pillars.add_cylinder_y(px, 21.0, pz_front + 4.2, 0.34, 0.3, 5.4, 8)

    # Two levels of panoramic glass players' dressing-room & Presidential viewing balconies
    bal_glass.add_box(0.0, 14.8, pz_front + 0.9, 24.4, 3.2, 0.32)
    bal_glass.add_box(0.0, 18.8, pz_front + 0.9, 24.4, 3.0, 0.32)
    bal_glass.add_box(0.0, 24.0, pz_front + 4.3, 14.0, 3.6, 0.32)

    # Grand 3-tier central upturned pagoda roof + twin 2-tier wing pagoda roofs with golden kalash finials
    _add_pagoda_roof(pagoda_roof, pagoda_trim, 0.0, 27.1, pz_rear + 1.5, 16.4, 11.2, tiers=3)
    _add_pagoda_roof(pagoda_roof, pagoda_trim, -10.8, 24.2, pz_rear + 2.5, 8.8, 9.6, tiers=2)
    _add_pagoda_roof(pagoda_roof, pagoda_trim, 10.8, 24.2, pz_rear + 2.5, 8.8, 9.6, tiers=2)

    # Remove flanking floating exterior boxes; South (180°) College End sits curved & strictly inside wall!
    meshes.extend(build_integrated_pavilion_bay(
        "HPCA_S_MonasteryWhite", SPEC, 180.0, 11.0, "mat_clubhouse_stone",
        roof_cap_name="HPCA_S_PagodaRoof", roof_cap_mat="mat_ptfe",
        with_trim_name="HPCA_S_PagodaTrim",
    ))

    # Pitched crimson-terracotta Himachali VIP shade canopies over North-East & North-West stands
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    vip_prof = [(rr0 + (i / 4) * (rr1 - rr0), ry0 + (i / 4) * (ry1 - ry0)) for i in range(5)]

    def vip_pitch(_th: float, v: float) -> float:
        return math.sin(v * math.pi) * 0.9

    meshes.append(build_arc_canopy("HPCA_VIPPagodaRoof_NE", "mat_ptfe", SPEC, vip_prof, 22, 58, 22, vip_pitch))
    meshes.append(build_arc_canopy("HPCA_VIPPagodaRoof_NW", "mat_ptfe", SPEC, vip_prof, 302, 338, 22, vip_pitch))

    meshes.extend([mon_white, crimson_pillars, pagoda_roof, pagoda_trim, bal_glass])

    # 4 corner floodlight masts (zero perimeter roof ring!)
    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
