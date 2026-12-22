#!/usr/bin/env python3
"""
PickMyView Modular Stadium Exporter & Multi-Angle Visual Diagnostic Renderer
1. Exports all 5 stadiums from blender/stadiums/*.py into:
   - public/models/stadiums/<slug>.glb
   - public/models/stadiums/<slug>_seats.json
2. Captures 4 multi-angle diagnostic renders per stadium into tmp/stadium-renders/<slug>/:
   - 01_overview.png (High 3/4 Overview)
   - 02_pavilion_end.png (North Bowler End / Pavilion View)
   - 03_roof_lighting.png (Roof Canopy & Floodlight Rig Close-Up)
   - 04_seat_pov.png (Eye-Level Seat POV)
3. Builds a 2x2 contact_sheet.png per stadium + tmp/stadium-renders/all_stadiums_contact_sheet.png.
"""

from __future__ import annotations

import json
import struct
import subprocess
import sys
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from blender.common_arch import HAS_BPY, ArchMesh, generate_aligned_seats
from blender.materials import MATERIAL_SPECS, PBR_DIR, create_blender_materials
from blender.stadiums import ALL_STADIUM_MODULES

MODELS_OUT = ROOT / "public" / "models" / "stadiums"
RENDERS_OUT = ROOT / "tmp" / "stadium-renders"


def validate_no_motera_leak(spec: dict[str, Any]):
    if spec["slug"] == "narendra-modi-stadium":
        return
    blob = json.dumps({"name": spec["name"], "ends": spec["ends"], "stands": spec["stands"]}).lower()
    for term in ("adani pavilion", "jio end"):
        if term in blob:
            raise ValueError(f"Copy-paste violation: '{term}' found in {spec['slug']}")


SKIP_SLIM_MESHES = {
    "Field_BermudaTurf",
    "Field_CentralPitch",
    "Field_CreasesAndRope",
    "Field_SightScreens",
    "Field_PerimeterWall",
    "Aisles_StepNosings",
}


def export_standalone_glb(meshes: list[ArchMesh], out_glb: Path, slim: bool = True):
    bin_chunks = bytearray()
    buffer_views: list[dict[str, Any]] = []
    accessors: list[dict[str, Any]] = []
    gltf_meshes: list[dict[str, Any]] = []
    nodes: list[dict[str, Any]] = []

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

    images: list[dict[str, Any]] = []
    textures: list[dict[str, Any]] = []
    tex_by_file: dict[str, int] = {}

    def get_tex_idx(filename: str | None) -> int | None:
        if slim or not filename:
            return None
        if filename in tex_by_file:
            return tex_by_file[filename]
        fpath = PBR_DIR / filename
        if not fpath.exists():
            return None
        bv_idx = append_bytes(fpath.read_bytes())
        img_idx = len(images)
        images.append({"bufferView": bv_idx, "mimeType": "image/png"})
        t_idx = len(textures)
        textures.append({"source": img_idx})
        tex_by_file[filename] = t_idx
        return t_idx

    materials: list[dict[str, Any]] = []
    mat_idx_map: dict[str, int] = {}
    for mspec in MATERIAL_SPECS:
        pbr: dict[str, Any] = {
            "baseColorFactor": mspec["baseColor"],
            "roughnessFactor": mspec["roughness"],
            "metallicFactor": mspec["metallic"],
        }
        t_idx = get_tex_idx(mspec.get("albedo"))
        if t_idx is not None:
            pbr["baseColorTexture"] = {"index": t_idx}

        mat_obj: dict[str, Any] = {
            "name": mspec["name"],
            "pbrMetallicRoughness": pbr,
            "doubleSided": bool(mspec.get("doubleSided", False)),
        }
        if mspec.get("alphaMode"):
            mat_obj["alphaMode"] = mspec["alphaMode"]
        if mspec.get("emissiveFactor"):
            mat_obj["emissiveFactor"] = mspec["emissiveFactor"]

        mat_idx_map[mspec["name"]] = len(materials)
        materials.append(mat_obj)

    for mesh in meshes:
        if not mesh.indices:
            continue
        if slim and mesh.name in SKIP_SLIM_MESHES:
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
        "asset": {"version": "2.0", "generator": "PickMyView Modular Architectural Kit"},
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


def export_via_blender(meshes: list[ArchMesh], out_glb: Path):
    import bpy  # type: ignore

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat_map = create_blender_materials()
    for m in meshes:
        obj = m.to_blender_object(mat_map)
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


def capture_webgl_diagnostic_renders():
    """Captures 4 real WebGL diagnostic renders per stadium via headless Chrome + builds contact sheets."""
    RENDERS_OUT.mkdir(parents=True, exist_ok=True)
    js_script = r"""
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const STADIUMS = [
  { slug: 'narendra-modi-stadium', name: 'Narendra Modi Stadium' },
  { slug: 'wankhede-stadium', name: 'Wankhede Stadium' },
  { slug: 'm-chinnaswamy-stadium', name: 'M. Chinnaswamy Stadium' },
  { slug: 'eden-gardens', name: 'Eden Gardens' },
  { slug: 'ma-chidambaram-stadium', name: 'M. A. Chidambaram Stadium' },
];

(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
  await page.click('button:has-text("Open 3D Explorer")');
  await page.waitForSelector('canvas', { timeout: 15000 });
  await page.waitForTimeout(800);

  for (const st of STADIUMS) {
    const outDir = path.join(process.cwd(), 'tmp/stadium-renders', st.slug);
    fs.mkdirSync(outDir, { recursive: true });

    await page.click('button:has-text("SWITCH")');
    await page.click('button:has-text("' + st.name + '")');
    await page.waitForTimeout(700);

    // 01: High 3/4 Overview
    await page.screenshot({ path: path.join(outDir, '01_overview.png'), animations: 'disabled', timeout: 60000 });

    // 02: North Bowler End / Pavilion View
    await page.click('button:has-text("Ref Calibration")');
    await page.click('button:has-text("2. North End Sightline")');
    await page.click('button:has-text("Close")');
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(outDir, '02_pavilion_end.png'), animations: 'disabled', timeout: 60000 });

    // 03: Roof & Floodlight Rig Close-Up
    await page.click('button:has-text("Ref Calibration")');
    await page.click('button:has-text("6. Roof & Floodlight Rig")');
    await page.click('button:has-text("Close")');
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(outDir, '03_roof_lighting.png'), animations: 'disabled', timeout: 60000 });

    // 04: Day Match Overview (to inspect canopy shadow & roof-to-bowl alignment)
    await page.click('button:has-text("Bowl")');
    const modeBtn = page.locator('button:has-text("Mode:")');
    await modeBtn.click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(outDir, '04_day_canopy.png'), animations: 'disabled', timeout: 60000 });
    await modeBtn.click();
    await page.waitForTimeout(300);
  }

  await browser.close();
})().catch(err => { console.error(err); process.exit(1); });
"""
    subprocess.run(["node", "-e", js_script], cwd=str(ROOT), check=True)

    # Stitch 2x2 contact_sheet.png per stadium + 5-row master overview sheet
    master_rows: list[Image.Image] = []
    for mod in ALL_STADIUM_MODULES:
        slug = mod.SPEC["slug"]
        sdir = RENDERS_OUT / slug
        shots = [
            ("01_overview.png", "Overview (Night)"),
            ("02_pavilion_end.png", "Pavilion / Bowler End"),
            ("03_roof_lighting.png", "Roof & Floodlights"),
            ("04_day_canopy.png", "Day Match & Canopy"),
        ]
        sheet = Image.new("RGB", (1280, 760), (28, 25, 23))
        draw = ImageDraw.Draw(sheet)
        draw.text((16, 12), f"{mod.SPEC['name']} ({mod.SPEC['city']}) | 4-Angle Diagnostic", fill=(234, 229, 220))
        row_strip = Image.new("RGB", (1600, 240), (28, 25, 23))
        rdraw = ImageDraw.Draw(row_strip)
        rdraw.text((12, 8), f"{mod.SPEC['name']} ({mod.SPEC['city']})", fill=(234, 229, 220))

        for idx, (fname, label) in enumerate(shots):
            p = sdir / fname
            if not p.exists():
                continue
            with Image.open(p) as im:
                im = im.convert("RGB")
                tile = im.resize((640, 360), Image.Resampling.LANCZOS)
                cx = (idx % 2) * 640
                cy = 40 + (idx // 2) * 360
                sheet.paste(tile, (cx, cy))
                draw.rectangle([cx + 8, cy + 8, cx + 220, cy + 32], fill=(28, 25, 23))
                draw.text((cx + 14, cy + 14), label, fill=(234, 229, 220))

                mini = im.resize((392, 206), Image.Resampling.LANCZOS)
                row_strip.paste(mini, (idx * 400 + 4, 30))

        sheet.save(sdir / "contact_sheet.png")
        master_rows.append(row_strip)

    if master_rows:
        master = Image.new("RGB", (1600, len(master_rows) * 240), (28, 25, 23))
        for i, row_im in enumerate(master_rows):
            master.paste(row_im, (0, i * 240))
        master.save(RENDERS_OUT / "all_stadiums_contact_sheet.png")


def main():
    MODELS_OUT.mkdir(parents=True, exist_ok=True)
    mode = "Blender BMesh + Draco GLB" if HAS_BPY else "Modular Python glTF 2.0 (.glb)"
    write_seats_json = "--with-seats-json" in sys.argv
    print(f"Exporting all {len(ALL_STADIUM_MODULES)} PickMyView modular stadiums | Mode: {mode}")

    for mod in ALL_STADIUM_MODULES:
        spec = mod.SPEC
        validate_no_motera_leak(spec)
        slug = spec["slug"]
        glb_path = MODELS_OUT / f"{slug}.glb"
        json_path = MODELS_OUT / f"{slug}_seats.json"

        meshes = mod.build_meshes()
        if HAS_BPY:
            export_via_blender(meshes, glb_path)
        else:
            export_standalone_glb(meshes, glb_path)

        if write_seats_json:
            seats = generate_aligned_seats(spec)
            payload = {
                "schemaVersion": "1.0",
                "venueId": spec["venueId"],
                "stadiumSlug": slug,
                "name": spec["name"],
                "city": spec["city"],
                "ends": spec["ends"],
                "seatCount": len(seats),
                "seats": seats,
            }
            json_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
            print(f"  [{slug}] {glb_path.name} ({round(glb_path.stat().st_size / 1024, 1)} KB) | {len(seats)} aligned seats")
        else:
            print(f"  [{slug}] {glb_path.name} ({round(glb_path.stat().st_size / 1024, 1)} KB)")

    if "--render" in sys.argv:
        print("Capturing multi-angle WebGL diagnostic renders into tmp/stadium-renders/...")
        capture_webgl_diagnostic_renders()
        print("Diagnostic renders & all_stadiums_contact_sheet.png ready!")


if __name__ == "__main__":
    main()
