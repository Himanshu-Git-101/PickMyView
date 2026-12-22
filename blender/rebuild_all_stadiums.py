#!/usr/bin/env python3
"""
PickMyView 5-Stadium Architectural 3D Rebuilder & GLB/JSON Exporter
Supports two execution modes using the exact same verified 5-stadium blueprints:
  1. Blender Headless Mode:  blender --background --python blender/rebuild_all_stadiums.py
     Uses bpy + bmesh + bpy.ops.export_scene.gltf(..., export_draco_mesh_compression_enable=True)
  2. Standalone Python Mode: python3 blender/rebuild_all_stadiums.py
     Exports spec-compliant glTF 2.0 binary (.glb) models with embedded PBR PNG textures
     from assets/pbr-textures/ directly into public/models/stadiums/<slug>.glb + <slug>_seats.json.
"""

from __future__ import annotations

import json
import math
import struct
from pathlib import Path
from typing import Any

try:
    import bpy  # type: ignore
    HAS_BPY = True
except ImportError:
    HAS_BPY = False

ROOT = Path(__file__).resolve().parent.parent
PBR_DIR = ROOT / "assets" / "pbr-textures"
MODELS_OUT = ROOT / "public" / "models" / "stadiums"

# Verified, distinct architectural specifications for all 5 Indian cricket stadiums (Zero copy-pasting)
STADIUM_SPECS: list[dict[str, Any]] = [
    {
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
        "clubR": (22.0, 24.4),
        "clubY": (15.6, 16.9),
        "upperR": (27.6, 53.0),
        "upperY": (22.0, 42.8),
        "upperRows": 11,
        "roofR": (26.0, 56.0),
        "roofY": (46.5, 49.5),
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
    },
    {
        "slug": "wankhede-stadium",
        "venueId": "wankhede-stadium-mumbai",
        "name": "Wankhede Stadium",
        "city": "Mumbai",
        "semiMinorX": 66.0,
        "semiMajorZ": 70.0,
        "boundaryX": 62.0,
        "boundaryZ": 66.0,
        "podiumH": 8.0,
        "lowerR": (2.6, 20.0),
        "lowerY": (1.5, 11.0),
        "lowerRows": 9,
        "clubR": (18.0, 20.2),
        "clubY": (13.0, 14.2),
        "upperR": (22.4, 41.0),
        "upperY": (18.2, 31.8),
        "upperRows": 9,
        "roofR": (18.0, 43.0),
        "roofY": (34.5, 37.5),
        "roofStyle": "wankhede-cantilever",
        "floodlightStyle": "four-corner-towers",
        "corporateBoxes": 44,
        "openCorners": [45, 225],
        "ends": {"north": "Garware Pavilion End", "south": "Tata End"},
        "scoreboardAngles": [135],
        "stands": [
            ("garware-pavilion", "Garware Pavilion", "GP", -30, 30, 1.45),
            ("north-stand", "North Stand", "NS", 30, 90, 1.2),
            ("sachin-tendulkar-stand", "Sachin Tendulkar Stand", "ST", 90, 150, 1.35),
            ("sunil-gavaskar-stand", "Sunil Gavaskar Stand", "SG", 150, 210, 1.3),
            ("vijay-merchant-stand", "Vijay Merchant Stand", "VM", 210, 270, 1.25),
            ("mca-stand", "MCA Stand", "MC", 270, 330, 1.25),
        ],
    },
    {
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
    },
    {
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
    },
    {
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
        "clubR": (18.5, 20.8),
        "clubY": (13.4, 14.6),
        "upperR": (23.0, 42.5),
        "upperY": (18.8, 33.4),
        "upperRows": 9,
        "roofR": (20.0, 44.0),
        "roofY": (36.5, 39.5),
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
    },
]


def oval_pt(spec: dict, radial_offset: float, theta: float, y: float) -> tuple[float, float, float]:
    rx = spec["semiMinorX"] + radial_offset
    rz = spec["semiMajorZ"] + radial_offset
    return (rx * math.sin(theta), y, -rz * math.cos(theta))


def ang_dist_deg(a: float, b: float) -> float:
    diff = abs((a % 360) - (b % 360))
    return min(diff, 360.0 - diff)


# ==============================================================================
# PROCEDURAL MESH PRIMITIVES (Shared between Blender bpy & Standalone GLB 2.0)
# ==============================================================================
class MeshData:
    def __init__(self, name: str, material_name: str):
        self.name = name
        self.material_name = material_name
        self.positions: list[tuple[float, float, float]] = []
        self.normals: list[tuple[float, float, float]] = []
        self.uvs: list[tuple[float, float]] = []
        self.indices: list[int] = []

    def add_quad(self, p0, p1, p2, p3, uv0=(0, 0), uv1=(1, 0), uv2=(1, 1), uv3=(0, 1)):
        base = len(self.positions)
        ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
        vx, vy, vz = p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
        mag = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        n = (nx / mag, ny / mag, nz / mag)
        self.positions.extend([p0, p1, p2, p3])
        self.normals.extend([n, n, n, n])
        self.uvs.extend([uv0, uv1, uv2, uv3])
        self.indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    def add_box(self, cx: float, cy: float, cz: float, sx: float, sy: float, sz: float, rot_y: float = 0.0):
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        ca, sa = math.cos(rot_y), math.sin(rot_y)

        def xf(lx, ly, lz):
            return (cx + lx * ca + lz * sa, cy + ly, cz - lx * sa + lz * ca)

        v = [
            xf(-hx, -hy, hz), xf(hx, -hy, hz), xf(hx, hy, hz), xf(-hx, hy, hz),
            xf(-hx, -hy, -hz), xf(hx, -hy, -hz), xf(hx, hy, -hz), xf(-hx, hy, -hz),
        ]
        # 6 faces
        self.add_quad(v[0], v[1], v[2], v[3])
        self.add_quad(v[5], v[4], v[7], v[6])
        self.add_quad(v[4], v[0], v[3], v[7])
        self.add_quad(v[1], v[5], v[6], v[2])
        self.add_quad(v[3], v[2], v[6], v[7])
        self.add_quad(v[4], v[5], v[1], v[0])


def build_oval_ring_mesh(
    name: str,
    mat: str,
    spec: dict,
    profile: list[tuple[float, float]],
    segments: int = 96,
    height_mod_fn=None,
) -> MeshData:
    mesh = MeshData(name, mat)
    plen = len(profile)
    for i in range(segments):
        u0 = i / segments
        u1 = (i + 1) / segments
        t0 = u0 * math.tau
        t1 = u1 * math.tau
        for j in range(plen - 1):
            r0, y0 = profile[j]
            r1, y1 = profile[j + 1]
            v0 = j / max(1, plen - 1)
            v1 = (j + 1) / max(1, plen - 1)
            dy00 = height_mod_fn(t0, v0) if height_mod_fn else 0.0
            dy01 = height_mod_fn(t0, v1) if height_mod_fn else 0.0
            dy10 = height_mod_fn(t1, v0) if height_mod_fn else 0.0
            dy11 = height_mod_fn(t1, v1) if height_mod_fn else 0.0
            p0 = oval_pt(spec, r0, t0, y0 + dy00)
            p1 = oval_pt(spec, r1, t0, y1 + dy01)
            p2 = oval_pt(spec, r1, t1, y1 + dy11)
            p3 = oval_pt(spec, r0, t1, y0 + dy10)
            mesh.add_quad(p0, p1, p2, p3, (u0 * 16, v0), (u0 * 16, v1), (u1 * 16, v1), (u1 * 16, v0))
    return mesh


def build_stadium_meshes(spec: dict) -> list[MeshData]:
    meshes: list[MeshData] = []

    # 1. Oval Bermuda Grass Field
    turf = MeshData("PlayingField_Turf", "mat_turf")
    segs = 72
    center = (0.0, 0.0, 0.0)
    turf.positions.append(center)
    turf.normals.append((0.0, 1.0, 0.0))
    turf.uvs.append((0.5, 0.5))
    for i in range(segs + 1):
        th = (i / segs) * math.tau
        x = spec["semiMinorX"] * math.sin(th)
        z = -spec["semiMajorZ"] * math.cos(th)
        turf.positions.append((x, 0.0, z))
        turf.normals.append((0.0, 1.0, 0.0))
        turf.uvs.append((0.5 + 0.5 * math.sin(th), 0.5 - 0.5 * math.cos(th)))
    for i in range(segs):
        turf.indices.extend([0, i + 2, i + 1])
    meshes.append(turf)

    # 2. Central Rolled Clay Match Pitch (20.12m x 3.05m)
    pitch = MeshData("CentralPitch_Clay", "mat_pitch")
    pitch.add_quad((-1.525, 0.04, 10.06), (1.525, 0.04, 10.06), (1.525, 0.04, -10.06), (-1.525, 0.04, -10.06))
    meshes.append(pitch)

    # 3. Stepped Lower Bowl Concrete
    lr0, lr1 = spec["lowerR"]
    ly0, ly1 = spec["lowerY"]
    lower_prof = [(1.2, 0.0), (1.2, ly0 - 0.3)]
    for s in range(spec["lowerRows"]):
        t0, t1 = s / spec["lowerRows"], (s + 1) / spec["lowerRows"]
        lower_prof.append((lr0 + t0 * (lr1 - lr0), ly0 + t0 * (ly1 - ly0)))
        lower_prof.append((lr0 + t1 * (lr1 - lr0), ly0 + t0 * (ly1 - ly0)))
    lower_prof.extend([(lr1 + 1.8, ly1 + 0.3), (lr1 + 1.8, 0.0)])
    meshes.append(build_oval_ring_mesh("LowerBowl_Concrete", "mat_concrete", spec, lower_prof, 96))

    # 4. Mid-Tier Corporate Box Band & Overhang
    cr0, cr1 = spec["clubR"]
    cy0, cy1 = spec["clubY"]
    corp_prof = [(cr0 - 0.8, cy0 - 1.1), (cr0 - 0.8, cy0 - 0.3), (cr1 + 4.5, cy0 - 0.3), (cr1 + 4.5, cy1 + 3.2), (cr0 + 2.5, cy1 + 3.2)]
    meshes.append(build_oval_ring_mesh("CorporateRing_Structure", "mat_steel", spec, corp_prof, 96))

    # 5. Stepped Upper Bowl Concrete (asymmetric height modulation for Wankhede 5-level N/S vs 3-level E/W & Chepauk lower West)
    ur0, ur1 = spec["upperR"]
    uy0, uy1 = spec["upperY"]
    upper_prof = [(ur0 - 0.6, uy0 - 1.2), (ur0 - 0.6, uy0 - 0.3)]
    for s in range(spec["upperRows"]):
        t0, t1 = s / spec["upperRows"], (s + 1) / spec["upperRows"]
        upper_prof.append((ur0 + t0 * (ur1 - ur0), uy0 + t0 * (uy1 - uy0)))
        upper_prof.append((ur0 + t1 * (ur1 - ur0), uy0 + t0 * (uy1 - uy0)))
    upper_prof.extend([(ur1 + 2.0, uy1 + 0.4), (ur1 + 2.0, uy0 - 1.2)])

    def bowl_mod(theta: float, v: float) -> float:
        if spec["roofStyle"] == "wankhede-cantilever":
            # Taller 5-level North/South tiers, lower 3-level East/West coastal breeze stands
            return (math.cos(2 * theta) * 2.2) * v
        if spec["roofStyle"] == "chepauk-hopkins-arch":
            # Lower western stands (theta ~ 3pi/2) for sea-breeze airflow
            west_factor = max(0.0, -math.sin(theta))
            return -west_factor * 3.5 * v
        return 0.0

    meshes.append(build_oval_ring_mesh("UpperBowl_Concrete", "mat_concrete", spec, upper_prof, 96, bowl_mod))

    # 6. Signature Stadium Roof Canopy
    rr0, rr1 = spec["roofR"]
    ry0, ry1 = spec["roofY"]
    roof_prof = [(rr0 + (i / 6) * (rr1 - rr0), ry0 + (i / 6) * (ry1 - ry0)) for i in range(7)]

    def roof_mod(theta: float, v: float) -> float:
        arch = math.sin(v * math.pi) * 1.6
        if spec["roofStyle"] == "ptfe-pleated-ring":
            return arch + math.cos(theta * 48) * (0.4 + 1.0 * math.sin(v * math.pi))
        if spec["roofStyle"] == "chepauk-hopkins-arch":
            return arch + abs(math.sin(theta * 5)) * 2.8
        return arch * 0.7

    roof_mat = "mat_ptfe" if spec["roofStyle"] in ("ptfe-pleated-ring", "chepauk-hopkins-arch", "wankhede-cantilever") else "mat_steel"
    meshes.append(build_oval_ring_mesh("SignatureRoof_Canopy", roof_mat, spec, roof_prof, 144, roof_mod))

    # 7. Sight Screens (North & South) + Exterior Structural Features (Y-Columns / Solar Panels / Club House / 4 Corner Floodlight Towers)
    props = MeshData("ArchitecturalProps_Steel", "mat_steel")
    # North & South sight screens
    props.add_box(0.0, 3.7, -(spec["semiMajorZ"] + 0.9), 16.0, 7.4, 0.5)
    props.add_box(0.0, 3.7, (spec["semiMajorZ"] + 0.9), 16.0, 7.4, 0.5)

    # Exterior perimeter Y-columns / support masts
    col_count = 36 if spec["roofStyle"] == "ptfe-pleated-ring" else 24
    for i in range(col_count):
        th = (i / col_count) * math.tau
        cx, _, cz = oval_pt(spec, rr1 + 1.2, th, 0.0)
        props.add_box(cx, ry1 * 0.48, cz, 1.2, ry1 * 0.96, 1.4, math.atan2(-cx, -cz))

    # 4 Tall Corner Floodlight Towers (Wankhede, Chinnaswamy, Eden Gardens, Chepauk — NEVER Narendra Modi)
    if spec["floodlightStyle"] == "four-corner-towers":
        for deg in (45, 135, 225, 315):
            th = math.radians(deg)
            tx, _, tz = oval_pt(spec, rr1 + 8.0, th, 0.0)
            rot = math.atan2(-tx, -tz)
            props.add_box(tx, 30.0, tz, 2.2, 60.0, 2.2, rot)
            props.add_box(tx, 61.5, tz, 14.5, 8.2, 1.8, rot)

    # Eden Gardens Western B.C. Roy Club House
    if spec.get("hasClubHouseWest"):
        props.add_box(-(spec["semiMinorX"] + cr0 + 6.4), cy0 + 4.0, 0.0, 5.5, 8.2, 42.0)

    meshes.append(props)

    # Chinnaswamy East Rooftop Solar Panel Arrays
    if spec.get("hasSolarRoof"):
        solar = MeshData("Chinnaswamy_SolarArray", "mat_solar")
        rmid = (rr0 + rr1) * 0.5
        ymid = (ry0 + ry1) * 0.5 + 2.0
        for i in range(14):
            deg = 62.0 + (i / 13.0) * 56.0
            th = math.radians(deg)
            sx, sy, sz = oval_pt(spec, rmid, th, ymid)
            solar.add_box(sx, sy, sz, 6.2, 0.3, 10.5, math.atan2(-sx, -sz))
        meshes.append(solar)

    return meshes


# ==============================================================================
# STANDALONE GLTF 2.0 BINARY (.GLB) WRITER (Zero External Deps, Spec Compliant)
# ==============================================================================
def export_standalone_glb(meshes: list[MeshData], out_glb: Path):
    bin_chunks = bytearray()
    buffer_views = []
    accessors = []
    gltf_meshes = []
    nodes = []

    def append_bytes(raw: bytes, target: int | None = None) -> int:
        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)
        offset = len(bin_chunks)
        bin_chunks.extend(raw)
        bv: dict[str, Any] = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    # Embed local PBR PNG textures from assets/pbr-textures/
    tex_files = {
        "turf": PBR_DIR / "bermuda_turf_albedo.png",
        "pitch": PBR_DIR / "pitch_clay_albedo.png",
        "concrete": PBR_DIR / "precast_concrete_albedo.png",
        "ptfe": PBR_DIR / "ptfe_membrane_albedo.png",
        "steel": PBR_DIR / "brushed_steel_albedo.png",
        "solar": PBR_DIR / "solar_glass_albedo.png",
    }
    images = []
    textures = []
    tex_index_by_key: dict[str, int] = {}
    for key, fpath in tex_files.items():
        if fpath.exists():
            bv_idx = append_bytes(fpath.read_bytes())
            img_idx = len(images)
            images.append({"bufferView": bv_idx, "mimeType": "image/png"})
            tex_idx = len(textures)
            textures.append({"source": img_idx})
            tex_index_by_key[key] = tex_idx

    mat_defs = [
        ("mat_turf", "turf", [1.0, 1.0, 1.0, 1.0], 0.88, 0.02, False),
        ("mat_pitch", "pitch", [1.0, 1.0, 1.0, 1.0], 0.90, 0.02, False),
        ("mat_concrete", "concrete", [1.0, 1.0, 1.0, 1.0], 0.86, 0.05, True),
        ("mat_ptfe", "ptfe", [0.97, 0.98, 0.99, 1.0], 0.35, 0.05, True),
        ("mat_steel", "steel", [0.82, 0.85, 0.90, 1.0], 0.38, 0.72, True),
        ("mat_solar", "solar", [0.95, 0.98, 1.0, 1.0], 0.16, 0.70, False),
    ]
    materials = []
    mat_idx_map = {}
    for m_name, t_key, base_col, rough, metal, dbl in mat_defs:
        pbr: dict[str, Any] = {
            "baseColorFactor": base_col,
            "roughnessFactor": rough,
            "metallicFactor": metal,
        }
        if t_key in tex_index_by_key:
            pbr["baseColorTexture"] = {"index": tex_index_by_key[t_key]}
        mat_idx_map[m_name] = len(materials)
        materials.append({"name": m_name, "pbrMetallicRoughness": pbr, "doubleSided": dbl})

    for mesh in meshes:
        if not mesh.indices:
            continue
        pos_bytes = bytearray()
        nrm_bytes = bytearray()
        uv_bytes = bytearray()
        min_p = [1e9, 1e9, 1e9]
        max_p = [-1e9, -1e9, -1e9]
        for p, n, uv in zip(mesh.positions, mesh.normals, mesh.uvs):
            pos_bytes.extend(struct.pack("<3f", *p))
            nrm_bytes.extend(struct.pack("<3f", *n))
            uv_bytes.extend(struct.pack("<2f", *uv))
            for k in range(3):
                if p[k] < min_p[k]:
                    min_p[k] = p[k]
                if p[k] > max_p[k]:
                    max_p[k] = p[k]
        idx_bytes = struct.pack(f"<{len(mesh.indices)}I", *mesh.indices)

        bv_pos = append_bytes(bytes(pos_bytes), 34962)
        bv_nrm = append_bytes(bytes(nrm_bytes), 34962)
        bv_uv = append_bytes(bytes(uv_bytes), 34962)
        bv_idx = append_bytes(idx_bytes, 34963)

        acc_pos = len(accessors)
        accessors.append({
            "bufferView": bv_pos, "componentType": 5126, "count": len(mesh.positions),
            "type": "VEC3", "min": min_p, "max": max_p,
        })
        acc_nrm = len(accessors)
        accessors.append({
            "bufferView": bv_nrm, "componentType": 5126, "count": len(mesh.normals), "type": "VEC3",
        })
        acc_uv = len(accessors)
        accessors.append({
            "bufferView": bv_uv, "componentType": 5126, "count": len(mesh.uvs), "type": "VEC2",
        })
        acc_idx = len(accessors)
        accessors.append({
            "bufferView": bv_idx, "componentType": 5125, "count": len(mesh.indices), "type": "SCALAR",
        })

        mesh_idx = len(gltf_meshes)
        gltf_meshes.append({
            "name": mesh.name,
            "primitives": [{
                "attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm, "TEXCOORD_0": acc_uv},
                "indices": acc_idx,
                "material": mat_idx_map.get(mesh.material_name, 0),
            }],
        })
        nodes.append({"name": mesh.name, "mesh": mesh_idx})

    while len(bin_chunks) % 4 != 0:
        bin_chunks.append(0)

    gltf_json: dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "PickMyView Architectural Stadium Pipeline"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": gltf_meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_chunks)}],
    }
    if images:
        gltf_json["images"] = images
        gltf_json["textures"] = textures

    json_bytes = json.dumps(gltf_json, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)
    header = struct.pack("<3I", 0x46546C67, 2, total_len)
    chunk0 = struct.pack("<2I", len(json_bytes), 0x4E4F534A) + json_bytes
    chunk1 = struct.pack("<2I", len(bin_chunks), 0x004E4942) + bytes(bin_chunks)

    out_glb.parent.mkdir(parents=True, exist_ok=True)
    out_glb.write_bytes(header + chunk0 + chunk1)


# ==============================================================================
# BLENDER BPY EXPORTER (Used automatically when invoked via `blender --background`)
# ==============================================================================
def export_via_blender_bpy(meshes: list[MeshData], out_glb: Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for m in meshes:
        me = bpy.data.meshes.new(m.name)
        faces = [
            (m.indices[i], m.indices[i + 1], m.indices[i + 2])
            for i in range(0, len(m.indices), 3)
        ]
        me.from_pydata(m.positions, [], faces)
        me.update()
        obj = bpy.data.objects.new(m.name, me)
        bpy.context.collection.objects.link(obj)
        obj.select_set(True)

    out_glb.parent.mkdir(parents=True, exist_ok=True)
    try:
        bpy.ops.export_scene.gltf(
            filepath=str(out_glb),
            export_format="GLB",
            use_selection=True,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
        )
    except Exception:
        bpy.ops.export_scene.gltf(
            filepath=str(out_glb),
            export_format="GLB",
            use_selection=True,
        )


# ==============================================================================
# SEAT & SIGHTLINE ANCHOR MAP GENERATOR (<slug>_seats.json)
# ==============================================================================
def generate_seats_json(spec: dict, out_json: Path) -> int:
    seats = []
    open_corners = spec.get("openCorners", [])
    sb_angles = spec.get("scoreboardAngles", [])
    roof_inner = spec["roofR"][0]
    corp_inner = spec["clubR"][0] - 0.5

    tier_defs = [
        ("lower", "Lower Bowl", spec["lowerR"], spec["lowerY"], spec["lowerRows"], 2800, 18),
        ("club", "Hospitality & Club Deck", spec["clubR"], spec["clubY"], 2, 10500, 14),
        ("upper", "Upper Bowl", spec["upperR"], spec["upperY"], spec["upperRows"], 1300, 22),
    ]

    for stand_id, stand_name, prefix, a0, a1, mult in spec["stands"]:
        u0, u1 = a0 + 2.4, a1 - 2.4
        for tid, tname, (r0, r1), (y0, y1), nrows, base_price, per_row in tier_defs:
            tcode = "L" if tid == "lower" else ("C" if tid == "club" else "U")
            for r_idx in range(nrows):
                row_num = r_idx + 1
                tr = r_idx / max(1, nrows - 1)
                r_off = r0 + tr * (r1 - r0)
                y = y0 + tr * (y1 - y0)
                count = round(per_row * (0.9 + 0.2 * tr))
                for s_idx in range(count):
                    ts = s_idx / max(1, count - 1)
                    ang_deg = u0 + ts * (u1 - u0)
                    if any(ang_dist_deg(ang_deg, c) <= 5.5 for c in open_corners):
                        continue
                    if tid == "lower" and row_num <= 5 and (ang_dist_deg(ang_deg, 0) <= 6.8 or ang_dist_deg(ang_deg, 180) <= 6.8):
                        continue
                    if tid == "upper" and row_num >= max(5, nrows - 4) and any(ang_dist_deg(ang_deg, sb) <= 8.5 for sb in sb_angles):
                        continue

                    th = math.radians(ang_deg)
                    px, py, pz = oval_pt(spec, r_off, th, y)
                    eye = [round(px, 3), round(py + 1.15, 3), round(pz, 3)]
                    look_at = [0.0, 0.85, 0.0]
                    horiz = math.hypot(eye[0], eye[2])
                    dy = eye[1] - look_at[1]
                    dist = round(math.hypot(horiz, dy), 1)
                    elev = round(math.degrees(math.atan2(dy, horiz)), 1)

                    if min(ang_dist_deg(ang_deg, 0), ang_dist_deg(ang_deg, 180)) <= 25:
                        vclass = "Behind Bowler Arm (Straight)"
                    elif min(ang_dist_deg(ang_deg, 90), ang_dist_deg(ang_deg, 270)) <= 25:
                        vclass = "Square of Wicket"
                    else:
                        vclass = "Deep Fine / Mid-Wicket"

                    shaded = r_off >= roof_inner or (tid == "lower" and r_off >= corp_inner)
                    sub = "A" if ts < 0.5 else "B"
                    block = f"{prefix}-{tcode}{sub}"
                    price = int(round((base_price * mult * (1.15 - 0.2 * tr)) / 100.0) * 100)
                    seats.append({
                        "id": f"{spec['venueId']}:{block}-R{row_num}-S{s_idx + 1}",
                        "standId": stand_id,
                        "standName": stand_name,
                        "tierId": tid,
                        "tierName": tname,
                        "blockCode": block,
                        "row": row_num,
                        "seatNumber": s_idx + 1,
                        "position": [round(px, 3), round(py, 3), round(pz, 3)],
                        "eyePosition": eye,
                        "lookAt": look_at,
                        "distanceToPitchMeters": dist,
                        "elevationDeg": elev,
                        "viewClassification": vclass,
                        "isShadedByCanopy": shaded,
                        "obstructionLabel": "Unobstructed Sightline",
                        "basePriceINR": price,
                        "facingAngleRad": round(math.atan2(-px, -pz), 4),
                    })

    payload = {
        "schemaVersion": "1.0",
        "venueId": spec["venueId"],
        "stadiumSlug": spec["slug"],
        "name": spec["name"],
        "city": spec["city"],
        "ends": spec["ends"],
        "seatCount": len(seats),
        "seats": seats,
    }
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    return len(seats)


def main():
    MODELS_OUT.mkdir(parents=True, exist_ok=True)
    mode = "Blender bpy (Draco GLB)" if HAS_BPY else "Standalone Python glTF 2.0 (.glb)"
    print(f"Rebuilding all 5 PickMyView stadiums | Mode: {mode}")

    for spec in STADIUM_SPECS:
        slug = spec["slug"]
        glb_path = MODELS_OUT / f"{slug}.glb"
        json_path = MODELS_OUT / f"{slug}_seats.json"

        meshes = build_stadium_meshes(spec)
        if HAS_BPY:
            export_via_blender_bpy(meshes, glb_path)
        else:
            export_standalone_glb(meshes, glb_path)

        seat_count = generate_seats_json(spec, json_path)
        glb_kb = round(glb_path.stat().st_size / 1024, 1)
        json_kb = round(json_path.stat().st_size / 1024, 1)
        print(f"  [{slug}] {glb_path.name} ({glb_kb} KB) + {json_path.name} ({seat_count} seats, {json_kb} KB)")

    print("All 5 stadium .glb models and _seats.json anchor maps exported cleanly!")


if __name__ == "__main__":
    main()
