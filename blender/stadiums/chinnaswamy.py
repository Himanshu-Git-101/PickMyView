"""M. Chinnaswamy Stadium (Bengaluru) — 40,000 Capacity Circular Ground with Solar Roof."""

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
    "slug": "m-chinnaswamy-stadium",
    "venueId": "chinnaswamy-stadium-bengaluru",
    "name": "M. Chinnaswamy Stadium",
    "city": "Bengaluru",
    "semiMinorX": 63.0,
    "semiMajorZ": 68.0,
    "boundaryX": 59.0,
    "boundaryZ": 64.0,
    "podiumH": 7.0,
    "lowerR": (2.5, 19.5),
    "lowerY": (1.5, 10.6),
    "lowerRows": 9,
    "clubR": (17.5, 19.8),
    "clubY": (12.6, 13.8),
    "upperR": (21.8, 39.2),
    "upperY": (17.8, 30.8),
    "upperRows": 9,
    "roofR": (19.0, 41.0),
    "roofY": (33.0, 36.2),
    "roofStyle": "chinnaswamy-solar-truss",
    "floodlightStyle": "four-corner-towers",
    "corporateBoxes": 48,
    "hasSolarRoof": True,
    "ends": {"north": "Anil Kumble End", "south": "Rahul Dravid End"},
    "scoreboardAngles": [48, 228],
    "stands": [
        ("anil-kumble-end", "Anil Kumble End (Block A)", "A", -22.5, 22.5, 1.4),
        ("gr-vishwanath-stand", "GR Vishwanath Stand (Block B)", "B", 22.5, 67.5, 1.15),
        ("javagal-srinath-stand", "Javagal Srinath Stand (East Solar, Block C)", "C", 67.5, 112.5, 1.25),
        ("d-corporate-stand", "D Corporate Stand", "D", 112.5, 157.5, 1.35),
        ("rahul-dravid-end", "Rahul Dravid End (Block E)", "E", 157.5, 202.5, 1.3),
        ("venkatesh-prasad-stand", "Venkatesh Prasad Stand", "VP", 202.5, 247.5, 1.1),
        ("syed-kirmani-stand", "Syed Kirmani Stand", "SK", 247.5, 292.5, 1.2),
        ("h-upper-stand", "H Upper Stand (North-West)", "H", 292.5, 337.5, 1.05),
    ],
}


def build_meshes() -> list[ArchMesh]:
    meshes = build_playing_field_kit(SPEC)
    meshes.append(build_chamfered_riser_bowl("Chinnaswamy_LowerBowl", SPEC, "lower", 0.0, 108))

    corp_prof = [(16.9, 11.7), (16.9, 12.5), (20.8, 14.2), (25.0, 14.2), (25.0, 17.0), (21.4, 17.0)]
    meshes.append(build_oval_loft("Chinnaswamy_PavilionBand", "mat_dark_steel", SPEC, corp_prof, 108))
    meshes.append(build_oval_loft("Chinnaswamy_PavilionGlass", "mat_glass", SPEC, [(21.0, 14.2), (21.0, 16.8)], 108))

    meshes.append(build_chamfered_riser_bowl("Chinnaswamy_UpperBowl", SPEC, "upper", 16.6, 108))
    meshes.extend(build_aisles_and_balustrades(SPEC))

    # Trussed Metal Sheet Roof Canopy
    rr0, rr1 = SPEC["roofR"]
    ry0, ry1 = SPEC["roofY"]
    roof_prof = [(rr0 + (i / 5) * (rr1 - rr0), ry0 + (i / 5) * (ry1 - ry0)) for i in range(6)]
    meshes.append(
        build_oval_loft(
            "Chinnaswamy_MetalRoof",
            "mat_steel",
            SPEC,
            roof_prof,
            108,
            lambda th, v: math.sin(v * math.pi) * 0.9,
            u_repeat=32.0,
        )
    )

    # Rooftop Photovoltaic Solar Panel Arrays on East Stands (Javagal Srinath Stand)
    solar = ArchMesh("Chinnaswamy_EastSolarPanels", "mat_solar")
    rmid = (rr0 + rr1) * 0.5
    ymid = (ry0 + ry1) * 0.5 + 1.35
    for i in range(16):
        deg = 58.0 + (i / 15.0) * 64.0
        th = math.radians(deg)
        sx, sy, sz = oval_pt(SPEC, rmid, th, ymid)
        solar.add_box(sx, sy, sz, 6.4, 0.25, 11.2, math.atan2(-sx, -sz))
    meshes.append(solar)

    # Exterior Steel Columns + KSCA Three-Level North Pavilion
    steel = ArchMesh("Chinnaswamy_PerimeterSteel", "mat_steel")
    for i in range(32):
        th = (i / 32) * math.tau
        cx, _, cz = oval_pt(SPEC, rr1 + 1.2, th, 0.0)
        steel.add_cylinder_y(cx, -7.0, cz, 0.8, 0.6, ry1 + 7.0, 8)
    steel.add_box(0.0, 17.2, -(SPEC["semiMajorZ"] + 23.0), 36.0, 7.2, 4.5)
    meshes.append(steel)

    meshes.extend(build_four_corner_towers(SPEC))
    return meshes
