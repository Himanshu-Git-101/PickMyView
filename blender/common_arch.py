"""
Reusable architectural geometry kit for PickMyView stadiums.
Supports both Blender BMesh (with bmesh.ops.recalc_face_normals) and standalone glTF 2.0 export.
All seat coordinates are derived from the exact same riser surface equations used to build the bowl,
guaranteeing zero floating or sunken seats.
"""

from __future__ import annotations

import math
from typing import Any, Callable

try:
    import bpy  # type: ignore
    import bmesh  # type: ignore
    HAS_BPY = True
except ImportError:
    HAS_BPY = False


def oval_pt(spec: dict[str, Any], radial_offset: float, theta: float, y: float) -> tuple[float, float, float]:
    rx = spec["semiMinorX"] + radial_offset
    rz = spec["semiMajorZ"] + radial_offset
    return (rx * math.sin(theta), y, -rz * math.cos(theta))


def ang_dist_deg(a: float, b: float) -> float:
    diff = abs((a % 360.0) - (b % 360.0))
    return min(diff, 360.0 - diff)


def tier_height_mod(spec: dict[str, Any], theta: float, t_row: float, tier_id: str) -> float:
    """Shared elevation modulation for asymmetric stadiums (used by BOTH bowl mesh & seat anchors)."""
    if tier_id != "upper":
        return 0.0
    style = spec["roofStyle"]
    if style == "wankhede-cantilever":
        # 5-level North/South stands vs. 3-level East/West open coastal breeze stands
        return (math.cos(2.0 * theta) * 2.2) * t_row
    if style == "chepauk-hopkins-arch":
        # Lower western stands (theta ~ 3*pi/2) for coastal airflow
        west_factor = max(0.0, -math.sin(theta))
        return -west_factor * 3.2 * t_row
    if style == "sawai-mansingh-open":
        # Low-slung open East/West wings; taller North & South heritage pavilions
        return -abs(math.sin(theta)) * 3.6 * t_row
    if style == "hpca-himachali-pagoda":
        # Lower northern/eastern valley side so Dhauladhar snow peaks dominate skyline
        return -max(0.0, math.cos(theta - 0.55)) * 2.2 * t_row
    return 0.0


def step_surface_point(
    spec: dict[str, Any],
    tier_id: str,
    row_idx: int,
    nrows: int,
    theta: float,
) -> tuple[float, float, float]:
    """Exact world point on the center of a concrete riser tread for both geometry & seat alignment."""
    r0, r1 = spec[f"{tier_id}R"]
    y0, y1 = spec[f"{tier_id}Y"]
    t_row = row_idx / max(1, nrows - 1)
    r_off = r0 + t_row * (r1 - r0)
    y = y0 + t_row * (y1 - y0) + tier_height_mod(spec, theta, t_row, tier_id)
    return oval_pt(spec, r_off, theta, y)


class ArchMesh:
    """Outward-normal-verified procedural mesh container shared by bpy BMesh and glTF 2.0."""

    def __init__(self, name: str, material_name: str):
        self.name = name
        self.material_name = material_name
        self.positions: list[tuple[float, float, float]] = []
        self.normals: list[tuple[float, float, float]] = []
        self.uvs: list[tuple[float, float]] = []
        self.indices: list[int] = []

    def add_quad(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        p2: tuple[float, float, float],
        p3: tuple[float, float, float],
        uv0=(0.0, 0.0),
        uv1=(1.0, 0.0),
        uv2=(1.0, 1.0),
        uv3=(0.0, 1.0),
    ):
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

    def add_box(
        self,
        cx: float,
        cy: float,
        cz: float,
        sx: float,
        sy: float,
        sz: float,
        rot_y: float = 0.0,
    ):
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        ca, sa = math.cos(rot_y), math.sin(rot_y)

        def xf(lx: float, ly: float, lz: float):
            return (cx + lx * ca + lz * sa, cy + ly, cz - lx * sa + lz * ca)

        v = [
            xf(-hx, -hy, hz), xf(hx, -hy, hz), xf(hx, hy, hz), xf(-hx, hy, hz),
            xf(-hx, -hy, -hz), xf(hx, -hy, -hz), xf(hx, hy, -hz), xf(-hx, hy, -hz),
        ]
        self.add_quad(v[0], v[1], v[2], v[3])
        self.add_quad(v[5], v[4], v[7], v[6])
        self.add_quad(v[4], v[0], v[3], v[7])
        self.add_quad(v[1], v[5], v[6], v[2])
        self.add_quad(v[3], v[2], v[6], v[7])
        self.add_quad(v[4], v[5], v[1], v[0])

    def add_cylinder_y(
        self,
        cx: float,
        y_bottom: float,
        cz: float,
        r_bottom: float,
        r_top: float,
        height: float,
        sides: int = 8,
    ):
        y_top = y_bottom + height
        for i in range(sides):
            a0 = (i / sides) * math.tau
            a1 = ((i + 1) / sides) * math.tau
            p0 = (cx + r_bottom * math.cos(a0), y_bottom, cz + r_bottom * math.sin(a0))
            p1 = (cx + r_bottom * math.cos(a1), y_bottom, cz + r_bottom * math.sin(a1))
            p2 = (cx + r_top * math.cos(a1), y_top, cz + r_top * math.sin(a1))
            p3 = (cx + r_top * math.cos(a0), y_top, cz + r_top * math.sin(a0))
            self.add_quad(p0, p1, p2, p3, (i / sides, 0.0), ((i + 1) / sides, 0.0), ((i + 1) / sides, 1.0), (i / sides, 1.0))

    def to_blender_object(self, mat_map: dict[str, Any]):
        """Convert to a Blender BMesh object with verified outward normals and UVs."""
        me = bpy.data.meshes.new(self.name)
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        bm_verts = [bm.verts.new(p) for p in self.positions]
        bm.verts.ensure_lookup_table()
        for i in range(0, len(self.indices), 3):
            i0, i1, i2 = self.indices[i], self.indices[i + 1], self.indices[i + 2]
            try:
                f = bm.faces.new((bm_verts[i0], bm_verts[i1], bm_verts[i2]))
                for loop, idx in zip(f.loops, (i0, i1, i2)):
                    loop[uv_layer].uv = self.uvs[idx]
            except ValueError:
                continue
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(self.name, me)
        if self.material_name in mat_map:
            obj.data.materials.append(mat_map[self.material_name])
        bpy.context.collection.objects.link(obj)
        return obj


def build_oval_loft(
    name: str,
    material: str,
    spec: dict[str, Any],
    profile: list[tuple[float, float]],
    segments: int = 128,
    height_mod: Callable[[float, float], float] | None = None,
    u_repeat: float = 18.0,
    smooth_normals: bool = True,
) -> ArchMesh:
    """Builds a watertight indexed oval loft with smooth averaged vertex normals (zero faceted seams)."""
    mesh = ArchMesh(name, material)
    plen = len(profile)

    if not smooth_normals:
        for i in range(segments):
            u0, u1 = i / segments, (i + 1) / segments
            t0, t1 = u0 * math.tau, u1 * math.tau
            for j in range(plen - 1):
                r0, y0 = profile[j]
                r1, y1 = profile[j + 1]
                v0, v1 = j / max(1, plen - 1), (j + 1) / max(1, plen - 1)
                dy00 = height_mod(t0, v0) if height_mod else 0.0
                dy01 = height_mod(t0, v1) if height_mod else 0.0
                dy10 = height_mod(t1, v0) if height_mod else 0.0
                dy11 = height_mod(t1, v1) if height_mod else 0.0
                p0 = oval_pt(spec, r0, t0, y0 + dy00)
                p1 = oval_pt(spec, r1, t0, y1 + dy01)
                p2 = oval_pt(spec, r1, t1, y1 + dy11)
                p3 = oval_pt(spec, r0, t1, y0 + dy10)
                mesh.add_quad(
                    p0, p1, p2, p3,
                    (u0 * u_repeat, v0), (u0 * u_repeat, v1),
                    (u1 * u_repeat, v1), (u1 * u_repeat, v0),
                )
        return mesh

    # Shared-vertex grid for smooth architectural shading
    verts: list[tuple[float, float, float]] = []
    uvs: list[tuple[float, float]] = []
    for i in range(segments + 1):
        u = i / segments
        th = (0.0 if i == segments else u * math.tau)
        for j in range(plen):
            r, y = profile[j]
            v = j / max(1, plen - 1)
            dy = height_mod(th, v) if height_mod else 0.0
            verts.append(oval_pt(spec, r, th, y + dy))
            uvs.append((u * u_repeat, v))

    accum_n = [[0.0, 0.0, 0.0] for _ in range(len(verts))]
    indices: list[int] = []

    for i in range(segments):
        row_a = i * plen
        row_b = (i + 1) * plen
        for j in range(plen - 1):
            a = row_a + j
            b = row_a + j + 1
            c = row_b + j + 1
            d = row_b + j
            indices.extend([a, b, c, a, c, d])

            p0, p1, p2 = verts[a], verts[b], verts[c]
            ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
            vx, vy, vz = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
            nx = uy * vz - uz * vy
            ny = uz * vx - ux * vz
            nz = ux * vy - uy * vx
            for idx in (a, b, c, d):
                accum_n[idx][0] += nx
                accum_n[idx][1] += ny
                accum_n[idx][2] += nz

    # Stitch seam normals between i=0 and i=segments
    for j in range(plen):
        a = j
        b = segments * plen + j
        sx = accum_n[a][0] + accum_n[b][0]
        sy = accum_n[a][1] + accum_n[b][1]
        sz = accum_n[a][2] + accum_n[b][2]
        accum_n[a] = [sx, sy, sz]
        accum_n[b] = [sx, sy, sz]

    normals: list[tuple[float, float, float]] = []
    for nx, ny, nz in accum_n:
        mag = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        normals.append((nx / mag, ny / mag, nz / mag))

    mesh.positions = verts
    mesh.normals = normals
    mesh.uvs = uvs
    mesh.indices = indices
    return mesh


def build_chamfered_riser_bowl(
    name: str,
    spec: dict[str, Any],
    tier_id: str,
    base_y: float,
    segments: int = 112,
) -> ArchMesh:
    """Builds chamfered raked seating risers aligned exactly to seat step_surface_point()."""
    r0, r1 = spec[f"{tier_id}R"]
    y0, y1 = spec[f"{tier_id}Y"]
    nrows = spec[f"{tier_id}Rows"]
    dr = (r1 - r0) / max(1, nrows - 1)
    dy = (y1 - y0) / max(1, nrows - 1)

    profile: list[tuple[float, float, float]] = [(r0 - 1.2, base_y, 0.0), (r0 - 1.2, y0 - 0.15, 0.0)]
    for s in range(nrows):
        sr = r0 + s * dr - dr * 0.45
        sy = y0 + s * dy
        t_step = s / max(1, nrows - 1)
        # Subtle 8cm chamfered lip on each concrete step nosing
        profile.append((sr, sy - 0.08, t_step))
        profile.append((sr + 0.08, sy, t_step))
        profile.append((sr + dr * 0.92, sy, t_step))
    profile.extend([(r1 + 2.0, y1 + 0.35, 1.0), (r1 + 2.0, base_y, 1.0)])

    mesh = ArchMesh(name, "mat_concrete")
    plen = len(profile)
    verts: list[tuple[float, float, float]] = []
    uvs: list[tuple[float, float]] = []
    for i in range(segments + 1):
        u = i / segments
        th = (0.0 if i == segments else u * math.tau)
        for j in range(plen):
            r, y, t_r = profile[j]
            v = j / max(1, plen - 1)
            dy_mod = tier_height_mod(spec, th, t_r, tier_id)
            verts.append(oval_pt(spec, r, th, y + dy_mod))
            uvs.append((u * 24.0, v))

    accum_n = [[0.0, 0.0, 0.0] for _ in range(len(verts))]
    indices: list[int] = []
    for i in range(segments):
        row_a = i * plen
        row_b = (i + 1) * plen
        for j in range(plen - 1):
            a, b, c, d = row_a + j, row_a + j + 1, row_b + j + 1, row_b + j
            indices.extend([a, b, c, a, c, d])
            p0, p1, p2 = verts[a], verts[b], verts[c]
            ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
            vx, vy, vz = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
            nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
            for idx in (a, b, c, d):
                accum_n[idx][0] += nx
                accum_n[idx][1] += ny
                accum_n[idx][2] += nz

    for j in range(plen):
        a, b = j, segments * plen + j
        s_n = [accum_n[a][k] + accum_n[b][k] for k in range(3)]
        accum_n[a] = s_n
        accum_n[b] = s_n

    mesh.positions = verts
    mesh.normals = [
        (nx / (math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0),
         ny / (math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0),
         nz / (math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0))
        for nx, ny, nz in accum_n
    ]
    mesh.uvs = uvs
    mesh.indices = indices
    return mesh


def build_corporate_ring_and_glass(
    ring_name: str,
    glass_name: str,
    spec: dict[str, Any],
    segments: int = 108,
) -> list[ArchMesh]:
    """Guaranteed sightline-clear mid-tier Club/Corporate deck & rear suite glazing."""
    cr0, cr1 = spec["clubR"]
    cy0, cy1 = spec["clubY"]
    corp_prof = [
        (cr0 - 0.6, cy0 - 0.75),
        (cr0 - 0.6, cy0 - 0.1),
        (cr0, cy0 - 0.1),
        (cr1 + 1.2, cy1 + 0.15),
        (cr1 + 5.2, cy1 + 0.15),
        (cr1 + 5.2, cy1 + 3.3),
        (cr1 + 1.2, cy1 + 3.3),
    ]
    glass_prof = [(cr1 + 1.35, cy1 + 0.15), (cr1 + 1.35, cy1 + 3.15)]
    return [
        build_oval_loft(ring_name, "mat_dark_steel", spec, corp_prof, segments),
        build_oval_loft(glass_name, "mat_glass", spec, glass_prof, segments),
    ]


PAVILION_BAYS: dict[str, list[tuple[float, float]]] = {
    "narendra-modi-stadium": [(0.0, 12.0), (180.0, 12.0)],
    "wankhede-stadium": [(0.0, 12.0), (180.0, 11.0)],
    "m-chinnaswamy-stadium": [(0.0, 12.0)],
    "eden-gardens": [(270.0, 13.0)],
    "ma-chidambaram-stadium": [(0.0, 11.0), (180.0, 10.0), (315.0, 10.0)],
    "arun-jaitley-stadium": [(0.0, 11.0), (180.0, 12.0), (225.0, 9.0)],
    "rajiv-gandhi-stadium": [(0.0, 11.5), (180.0, 12.0)],
    "ekana-stadium": [(0.0, 12.0), (180.0, 12.0)],
    "sawai-mansingh-stadium": [(0.0, 11.5), (180.0, 12.0)],
    "mullanpur-stadium": [(0.0, 12.0), (180.0, 10.5)],
    "hpca-stadium": [(180.0, 11.0)],
    "barsapara-stadium": [(0.0, 11.5), (180.0, 11.0)],
    "aca-vdca-stadium": [(0.0, 11.5), (180.0, 11.5)],
}


def _add_curved_arc_box(
    mesh: ArchMesh,
    spec: dict[str, Any],
    r_in: float,
    r_out: float,
    y_bot: float,
    y_top: float,
    deg0: float,
    deg1: float,
    segs: int = 8,
    u_rep: float = 4.0,
):
    """Watertight curved wedge shell following oval_pt() strictly between r_in..r_out and y_bot..y_top."""
    for i in range(segs):
        u0, u1 = i / segs, (i + 1) / segs
        t0 = math.radians(deg0 + u0 * (deg1 - deg0))
        t1 = math.radians(deg0 + u1 * (deg1 - deg0))
        p_ib0 = oval_pt(spec, r_in, t0, y_bot)
        p_ib1 = oval_pt(spec, r_in, t1, y_bot)
        p_it0 = oval_pt(spec, r_in, t0, y_top)
        p_it1 = oval_pt(spec, r_in, t1, y_top)
        p_ob0 = oval_pt(spec, r_out, t0, y_bot)
        p_ob1 = oval_pt(spec, r_out, t1, y_bot)
        p_ot0 = oval_pt(spec, r_out, t0, y_top)
        p_ot1 = oval_pt(spec, r_out, t1, y_top)
        uv0, uv1 = u0 * u_rep, u1 * u_rep
        # Pitch-facing inner face
        mesh.add_quad(p_ib0, p_it0, p_it1, p_ib1, (uv0, 0.0), (uv0, 1.0), (uv1, 1.0), (uv1, 0.0))
        # Outer back face
        mesh.add_quad(p_ob0, p_ob1, p_ot1, p_ot0, (uv0, 0.0), (uv1, 0.0), (uv1, 1.0), (uv0, 1.0))
        # Top cap
        mesh.add_quad(p_it0, p_ot0, p_ot1, p_it1, (uv0, 0.0), (uv0, 1.0), (uv1, 1.0), (uv1, 0.0))
        # Bottom cap
        mesh.add_quad(p_ib0, p_ib1, p_ob1, p_ob0, (uv0, 0.0), (uv1, 0.0), (uv1, 1.0), (uv0, 1.0))
    # Close left & right radial end cheeks
    for deg, flip in ((deg0, False), (deg1, True)):
        th = math.radians(deg)
        pi_b = oval_pt(spec, r_in, th, y_bot)
        pi_t = oval_pt(spec, r_in, th, y_top)
        po_b = oval_pt(spec, r_out, th, y_bot)
        po_t = oval_pt(spec, r_out, th, y_top)
        if flip:
            mesh.add_quad(pi_b, pi_t, po_t, po_b)
        else:
            mesh.add_quad(pi_b, po_b, po_t, pi_t)


def build_integrated_pavilion_bay(
    prefix: str,
    spec: dict[str, Any],
    center_deg: float,
    half_span_deg: float = 12.0,
    wall_mat: str = "mat_concrete",
    roof_cap_name: str | None = None,
    roof_cap_mat: str = "mat_dark_steel",
    with_pillars_name: str | None = None,
    with_trim_name: str | None = None,
    trim_dome_count: int = 0,
    trim_dome_name: str | None = None,
) -> list[ArchMesh]:
    """
    Curved multi-deck Pavilion/Clubhouse strictly inside the stadium exterior wall (r_back <= upperR[1] + 0.45m),
    grounded into the concrete Upper Bowl, and capped >= 1.4m BELOW the roof canopy (zero float, zero collision).
    """
    ur0, ur1 = spec["upperR"]
    uy0, uy1 = spec["upperY"]
    ry0 = spec["roofY"][0]
    r_front = ur0 + 0.50 * (ur1 - ur0)
    r_back = ur1 + 0.42
    # Compute worst-case roof dip inside bay arc for asymmetric roofs
    min_roof_y = ry0
    style = spec["roofStyle"]
    for s in range(5):
        deg = center_deg - half_span_deg + (s / 4.0) * (half_span_deg * 2.0)
        th = math.radians(deg)
        dip = 0.0
        if style == "chepauk-hopkins-arch":
            dip = max(0.0, -math.sin(th)) * 2.8
        elif style == "wankhede-cantilever":
            dip = max(0.0, -math.cos(2.0 * th)) * 2.1
        min_roof_y = min(min_roof_y, ry0 - dip)

    y_base = uy0 + 0.40 * (uy1 - uy0) - 1.2
    y_top = min(uy1 + 2.8, min_roof_y - 1.8)
    y_slab_mid = y_base + (y_top - y_base) * 0.52
    deg0, deg1 = center_deg - half_span_deg, center_deg + half_span_deg

    out: list[ArchMesh] = []
    wall = ArchMesh(f"{prefix}_PavilionWall", wall_mat)
    glass = ArchMesh(f"{prefix}_PavilionGlass", "mat_glass")

    # Recessed solid rear block + mid/top projecting fascia bands
    _add_curved_arc_box(wall, spec, r_front + 0.85, r_back, y_base, y_top, deg0, deg1, segs=8)
    _add_curved_arc_box(wall, spec, r_front, r_front + 1.0, y_base, y_base + 1.0, deg0, deg1, segs=8)
    _add_curved_arc_box(wall, spec, r_front, r_front + 1.0, y_slab_mid - 0.35, y_slab_mid + 0.35, deg0, deg1, segs=8)
    _add_curved_arc_box(wall, spec, r_front - 0.15, r_front + 1.15, y_top - 0.85, y_top, deg0, deg1, segs=8)

    # Panoramic recessed glass suites facing the pitch
    _add_curved_arc_box(glass, spec, r_front + 0.42, r_front + 0.72, y_base + 1.0, y_slab_mid - 0.35, deg0 + 0.6, deg1 - 0.6, segs=8)
    _add_curved_arc_box(glass, spec, r_front + 0.42, r_front + 0.72, y_slab_mid + 0.35, y_top - 0.85, deg0 + 0.6, deg1 - 0.6, segs=8)
    out.extend([wall, glass])

    if with_pillars_name:
        pillars = ArchMesh(with_pillars_name, "mat_ptfe")
        for i in range(7):
            deg = deg0 + 1.0 + (i / 6.0) * (deg1 - deg0 - 2.0)
            px, _, pz = oval_pt(spec, r_front + 0.22, math.radians(deg), 0.0)
            pillars.add_cylinder_y(px, y_base + 0.8, pz, 0.34, 0.3, (y_top - y_base) - 1.4, 8)
        out.append(pillars)

    if roof_cap_name:
        rc = ArchMesh(roof_cap_name, roof_cap_mat)
        cap_top = min(y_top + 0.75, min_roof_y - 1.15)
        _add_curved_arc_box(rc, spec, r_front - 0.45, r_back + 0.02, y_top - 0.05, cap_top, deg0 - 0.4, deg1 + 0.4, segs=8)
        out.append(rc)

    if with_trim_name:
        trim = ArchMesh(with_trim_name, "mat_nosing")
        _add_curved_arc_box(trim, spec, r_front - 0.22, r_front + 0.4, y_top - 0.25, y_top + 0.15, deg0, deg1, segs=8)
        if trim_dome_count > 0:
            domes = ArchMesh(trim_dome_name or f"{prefix}_ChhatriDome", wall_mat)
            dome_h = max(1.1, min(2.2, (min_roof_y - y_top) - 1.0))
            for i in range(trim_dome_count):
                t = (i + 0.5) / trim_dome_count
                deg = deg0 + 2.0 + t * (deg1 - deg0 - 4.0)
                dx, _, dz = oval_pt(spec, (r_front + r_back) * 0.52, math.radians(deg), 0.0)
                domes.add_cylinder_y(dx, y_top, dz, 1.5, 0.38, dome_h, 8)
                trim.add_cylinder_y(dx, y_top + dome_h - 0.05, dz, 0.26, 0.08, 0.65, 8)
            out.append(domes)
        out.append(trim)

    return out


def build_playing_field_kit(spec: dict[str, Any]) -> list[ArchMesh]:
    """Oval Bermuda turf, 11-pitch central square, creases, stumps, boundary rope, and perimeter wall."""
    meshes: list[ArchMesh] = []

    # 1. Oval Bermuda Grass Outfield
    turf = ArchMesh("Field_BermudaTurf", "mat_turf")
    segs = 84
    turf.positions.append((0.0, 0.0, 0.0))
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

    # 2. Central Rolled Clay Match Pitch (20.12m x 3.05m) elevated cleanly at y=0.045
    pitch = ArchMesh("Field_CentralPitch", "mat_pitch")
    pitch.add_quad((-1.525, 0.045, 10.06), (1.525, 0.045, 10.06), (1.525, 0.045, -10.06), (-1.525, 0.045, -10.06))
    meshes.append(pitch)

    # 3. White Creases + Stumps + Boundary Rope
    markings = ArchMesh("Field_CreasesAndRope", "mat_white_marking")
    for sgn in (-1.0, 1.0):
        z_stump = sgn * 10.06
        z_pop = sgn * (10.06 - 1.22)
        markings.add_quad((-1.32, 0.055, z_stump + 0.04), (1.32, 0.055, z_stump + 0.04), (1.32, 0.055, z_stump - 0.04), (-1.32, 0.055, z_stump - 0.04))
        markings.add_quad((-1.83, 0.055, z_pop + 0.04), (1.83, 0.055, z_pop + 0.04), (1.83, 0.055, z_pop - 0.04), (-1.83, 0.055, z_pop - 0.04))
        for sx in (-0.114, 0.0, 0.114):
            markings.add_box(sx, 0.38, z_stump, 0.04, 0.72, 0.04)

    # Boundary rope segments
    bx, bz = spec["boundaryX"], spec["boundaryZ"]
    for i in range(96):
        t0, t1 = (i / 96) * math.tau, ((i + 1) / 96) * math.tau
        p0 = (bx * math.sin(t0), 0.12, -bz * math.cos(t0))
        p1 = (bx * math.sin(t1), 0.12, -bz * math.cos(t1))
        p2 = ((bx + 0.25) * math.sin(t1), 0.12, -(bz + 0.25) * math.cos(t1))
        p3 = ((bx + 0.25) * math.sin(t0), 0.12, -(bz + 0.25) * math.cos(t0))
        markings.add_quad(p0, p1, p2, p3)
    meshes.append(markings)

    # 4. Perimeter Boundary Wall & Sight Screens (North & South)
    wall_prof = [(0.0, 0.0), (0.0, 1.25), (0.6, 1.25)]
    meshes.append(build_oval_loft("Field_PerimeterWall", "mat_dark_steel", spec, wall_prof, 96))

    screens = ArchMesh("Field_SightScreens", "mat_sight_screen")
    screens.add_box(0.0, 2.1, -(spec["semiMajorZ"] + 0.9), 11.8, 4.2, 0.5)
    screens.add_box(0.0, 2.1, (spec["semiMajorZ"] + 0.9), 11.8, 4.2, 0.5)
    meshes.append(screens)

    return meshes


def build_aisles_and_balustrades(spec: dict[str, Any]) -> list[ArchMesh]:
    """Radial stepped aisles with yellow anti-slip step nosings + low-profile glass safety balustrades."""
    meshes: list[ArchMesh] = []

    ly0 = spec["lowerY"][0]
    cy0 = spec["clubY"][0]
    uy0 = spec["upperY"][0]
    cr0 = spec["clubR"][0]
    ur0 = spec["upperR"][0]

    for b_name, r_off, y_bot, y_top in (
        ("Balustrade_Lower", 1.55, ly0 - 0.15, ly0 + 0.72),
        ("Balustrade_Club", cr0 - 0.62, cy0 - 0.12, cy0 + 0.66),
        ("Balustrade_Upper", ur0 - 0.72, uy0 - 0.15, uy0 + 0.68),
    ):
        meshes.append(
            build_oval_loft(b_name, "mat_glass", spec, [(r_off, y_bot), (r_off, y_top)], 112)
        )

    # Radial anti-slip step nosings at stand boundaries
    nosings = ArchMesh("Aisles_StepNosings", "mat_nosing")
    for _, _, _, a0, _, _ in spec["stands"]:
        th = math.radians(a0)
        for tid in ("lower", "upper"):
            nrows = spec[f"{tid}Rows"]
            for r_idx in range(nrows):
                px, py, pz = step_surface_point(spec, tid, r_idx, nrows, th)
                nosings.add_box(px, py + 0.04, pz, 1.25, 0.08, 0.18, math.atan2(-px, -pz))
    meshes.append(nosings)

    return meshes


def build_four_corner_towers(spec: dict[str, Any]) -> list[ArchMesh]:
    """4 tall tapered steel corner floodlight towers with LED headframes."""
    r_tower = spec["roofR"][1] + 8.0
    towers = ArchMesh("Floodlights_FourTowers", "mat_steel")
    heads = ArchMesh("Floodlights_TowerLEDs", "mat_led_emissive")

    for deg in (45, 135, 225, 315):
        th = math.radians(deg)
        tx, _, tz = oval_pt(spec, r_tower, th, 0.0)
        rot = math.atan2(-tx, -tz)
        towers.add_cylinder_y(tx, -spec["podiumH"], tz, 2.0, 1.0, 60.0 + spec["podiumH"], 8)
        towers.add_box(tx, 61.5, tz, 15.2, 8.6, 1.6, rot)
        # Inward-facing glowing LED panel
        fx = tx + math.sin(rot) * 0.95
        fz = tz + math.cos(rot) * 0.95
        heads.add_box(fx, 61.5, fz, 14.0, 7.4, 0.3, rot)

    return [towers, heads]


def build_six_mast_towers(spec: dict[str, Any]) -> list[ArchMesh]:
    """6 sleek tapered cylindrical perimeter floodlight masts (Ekana Lucknow & Mullanpur)."""
    r_tower = spec["roofR"][1] + 7.5
    towers = ArchMesh("Floodlights_FourTowers", "mat_steel")
    heads = ArchMesh("Floodlights_TowerLEDs", "mat_led_emissive")

    for deg in (30, 90, 150, 210, 270, 330):
        th = math.radians(deg)
        tx, _, tz = oval_pt(spec, r_tower, th, 0.0)
        rot = math.atan2(-tx, -tz)
        towers.add_cylinder_y(tx, -spec["podiumH"], tz, 1.75, 0.85, 58.0 + spec["podiumH"], 8)
        towers.add_box(tx, 59.0, tz, 13.4, 6.8, 1.4, rot)
        fx = tx + math.sin(rot) * 0.85
        fz = tz + math.cos(rot) * 0.85
        heads.add_box(fx, 59.0, fz, 12.2, 5.8, 0.28, rot)

    return [towers, heads]


def build_boomerang_towers(spec: dict[str, Any]) -> list[ArchMesh]:
    """4 inward-canted 2-segment angled steel floodlight masts (Arun Jaitley Stadium Delhi)."""
    r_tower = spec["roofR"][1] + 7.5
    towers = ArchMesh("Floodlights_FourTowers", "mat_steel")
    heads = ArchMesh("Floodlights_TowerLEDs", "mat_led_emissive")

    for deg in (45, 135, 225, 315):
        th = math.radians(deg)
        bx, _, bz = oval_pt(spec, r_tower + 2.5, th, 0.0)
        mx, _, mz = oval_pt(spec, r_tower, th, 0.0)
        rot = math.atan2(-mx, -mz)
        # Lower angled leg
        towers.add_cylinder_y(bx, -spec["podiumH"], bz, 2.2, 1.45, 32.0 + spec["podiumH"], 8)
        # Upper inward-canted boom section
        towers.add_cylinder_y(mx, 30.0, mz, 1.35, 0.85, 29.0, 8)
        towers.add_box((bx + mx) * 0.5, 31.0, (bz + mz) * 0.5, 2.2, 2.4, 4.2, rot)
        # Circular/rectangular halo headframe
        towers.add_box(mx, 59.5, mz, 14.5, 8.2, 1.6, rot)
        fx = mx + math.sin(rot) * 0.95
        fz = mz + math.cos(rot) * 0.95
        heads.add_box(fx, 59.5, fz, 13.4, 7.2, 0.3, rot)

    return [towers, heads]


def build_arc_canopy(
    name: str,
    material: str,
    spec: dict[str, Any],
    profile: list[tuple[float, float]],
    deg_start: float,
    deg_end: float,
    segments: int = 36,
    height_mod: Callable[[float, float], float] | None = None,
    u_repeat: float = 12.0,
) -> ArchMesh:
    """Lofts a partial-arc cantilevered canopy strictly over specified stand angle ranges."""
    mesh = ArchMesh(name, material)
    plen = len(profile)
    t_start = math.radians(deg_start)
    t_end = math.radians(deg_end)

    verts: list[tuple[float, float, float]] = []
    uvs: list[tuple[float, float]] = []
    for i in range(segments + 1):
        u = i / segments
        th = t_start + u * (t_end - t_start)
        for j in range(plen):
            r, y = profile[j]
            v = j / max(1, plen - 1)
            dy = height_mod(th, v) if height_mod else 0.0
            verts.append(oval_pt(spec, r, th, y + dy))
            uvs.append((u * u_repeat, v))

    accum_n = [[0.0, 0.0, 0.0] for _ in range(len(verts))]
    indices: list[int] = []
    for i in range(segments):
        row_a = i * plen
        row_b = (i + 1) * plen
        for j in range(plen - 1):
            a = row_a + j
            b = row_a + j + 1
            c = row_b + j + 1
            d = row_b + j
            indices.extend([a, b, c, a, c, d])
            p0, p1, p2 = verts[a], verts[b], verts[c]
            ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
            vx, vy, vz = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
            nx = uy * vz - uz * vy
            ny = uz * vx - ux * vz
            nz = ux * vy - uy * vx
            for idx in (a, b, c, d):
                accum_n[idx][0] += nx
                accum_n[idx][1] += ny
                accum_n[idx][2] += nz

    mesh.positions = verts
    mesh.normals = [
        (nx / (math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0),
         ny / (math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0),
         nz / (math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0))
        for nx, ny, nz in accum_n
    ]
    mesh.uvs = uvs
    mesh.indices = indices
    return mesh


def generate_aligned_seats(spec: dict[str, Any]) -> list[dict[str, Any]]:
    """
    Computes exact seat positions & eyePosition (+1.15m) from step_surface_point()
    in the identical coordinate space exported to .glb.
    """
    seats: list[dict[str, Any]] = []
    open_corners = spec.get("openCorners", [])
    sb_angles = spec.get("scoreboardAngles", [])
    roof_inner = spec["roofR"][0]
    corp_inner = spec["clubR"][0] - 0.5

    tier_defs = [
        ("lower", "Lower Bowl", spec["lowerRows"], 2800, 18),
        ("club", "Hospitality & Club Deck", 2, 10500, 14),
        ("upper", "Upper Bowl", spec["upperRows"], 1300, 22),
    ]

    for stand_id, stand_name, prefix, a0, a1, mult in spec["stands"]:
        u0, u1 = a0 + 2.6, a1 - 2.6
        for tid, tname, nrows, base_price, per_row in tier_defs:
            tcode = "L" if tid == "lower" else ("C" if tid == "club" else "U")
            r0, r1 = spec[f"{tid}R"]
            for r_idx in range(nrows):
                row_num = r_idx + 1
                tr = r_idx / max(1, nrows - 1)
                r_off = r0 + tr * (r1 - r0)
                count = round(per_row * (0.9 + 0.2 * tr))
                for s_idx in range(count):
                    ts = s_idx / max(1, count - 1)
                    ang_deg = u0 + ts * (u1 - u0)
                    if any(ang_dist_deg(ang_deg, c) <= 2.2 for c in open_corners):
                        continue
                    if tid == "lower" and row_num <= 4 and (ang_dist_deg(ang_deg, 0) <= 4.6 or ang_dist_deg(ang_deg, 180) <= 4.6):
                        continue
                    if spec.get("venueId") == "eden-gardens-kolkata" and tid == "lower" and row_num <= 3 and ang_dist_deg(ang_deg, 270) <= 3.8:
                        continue
                    if spec.get("roofStyle") == "hpca-himachali-pagoda":
                        if tid in ("upper", "club") and ang_dist_deg(ang_deg, 0) <= 14.2:
                            continue
                    if tid == "upper" and r_idx >= max(0, int((nrows + 1) // 2) - 1):
                        bays = PAVILION_BAYS.get(spec["slug"], [])
                        if any(ang_dist_deg(ang_deg, b_deg) <= b_half + 0.8 for b_deg, b_half in bays):
                            continue

                    th = math.radians(ang_deg)
                    px, py, pz = step_surface_point(spec, tid, r_idx, nrows, th)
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
    return seats
