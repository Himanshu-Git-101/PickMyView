"""
Physically based Principled BSDF & glTF 2.0 material builders for PickMyView stadiums.
Maps local procedural PBR textures from assets/pbr-textures/ into albedo, roughness, and bump channels.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

try:
    import bpy  # type: ignore
    HAS_BPY = True
except ImportError:
    HAS_BPY = False

ROOT = Path(__file__).resolve().parent.parent
PBR_DIR = ROOT / "assets" / "pbr-textures"

MATERIAL_SPECS: list[dict[str, Any]] = [
    {
        "name": "mat_turf",
        "albedo": "bermuda_turf_albedo.png",
        "roughness_map": "bermuda_turf_roughness.png",
        "bump_map": "bermuda_turf_bump.png",
        "baseColor": [1.0, 1.0, 1.0, 1.0],
        "roughness": 0.88,
        "metallic": 0.02,
        "doubleSided": False,
    },
    {
        "name": "mat_pitch",
        "albedo": "pitch_clay_albedo.png",
        "bump_map": "pitch_clay_bump.png",
        "baseColor": [1.0, 1.0, 1.0, 1.0],
        "roughness": 0.90,
        "metallic": 0.02,
        "doubleSided": False,
    },
    {
        "name": "mat_concrete",
        "albedo": "precast_concrete_albedo.png",
        "roughness_map": "precast_concrete_roughness.png",
        "bump_map": "precast_concrete_bump.png",
        "baseColor": [0.92, 0.93, 0.95, 1.0],
        "roughness": 0.86,
        "metallic": 0.04,
        "doubleSided": True,
    },
    {
        "name": "mat_ptfe",
        "albedo": "ptfe_membrane_albedo.png",
        "bump_map": "ptfe_membrane_bump.png",
        "baseColor": [0.76, 0.78, 0.81, 1.0],
        "roughness": 0.58,
        "metallic": 0.04,
        "doubleSided": True,
    },
    {
        "name": "mat_steel",
        "albedo": "brushed_steel_albedo.png",
        "roughness_map": "brushed_steel_roughness.png",
        "baseColor": [0.80, 0.84, 0.89, 1.0],
        "roughness": 0.36,
        "metallic": 0.74,
        "doubleSided": True,
    },
    {
        "name": "mat_dark_steel",
        "baseColor": [0.11, 0.14, 0.19, 1.0],
        "roughness": 0.52,
        "metallic": 0.65,
        "doubleSided": True,
    },
    {
        "name": "mat_glass",
        "baseColor": [0.72, 0.86, 0.95, 0.38],
        "roughness": 0.08,
        "metallic": 0.15,
        "doubleSided": True,
        "alphaMode": "BLEND",
    },
    {
        "name": "mat_solar",
        "albedo": "solar_glass_albedo.png",
        "roughness_map": "solar_glass_roughness.png",
        "baseColor": [0.95, 0.98, 1.0, 1.0],
        "roughness": 0.16,
        "metallic": 0.72,
        "doubleSided": False,
    },
    {
        "name": "mat_sight_screen",
        "baseColor": [0.08, 0.10, 0.13, 1.0],
        "roughness": 0.96,
        "metallic": 0.04,
        "doubleSided": False,
    },
    {
        "name": "mat_white_marking",
        "baseColor": [0.96, 0.96, 0.95, 1.0],
        "roughness": 0.55,
        "metallic": 0.0,
        "doubleSided": False,
    },
    {
        "name": "mat_nosing",
        "baseColor": [0.92, 0.76, 0.20, 1.0],
        "roughness": 0.45,
        "metallic": 0.05,
        "doubleSided": False,
    },
    {
        "name": "mat_led_emissive",
        "baseColor": [0.98, 0.99, 1.0, 1.0],
        "emissiveFactor": [0.95, 0.98, 1.0],
        "roughness": 0.2,
        "metallic": 0.2,
        "doubleSided": True,
    },
    {
        "name": "mat_clubhouse_stone",
        "baseColor": [0.89, 0.85, 0.78, 1.0],
        "roughness": 0.68,
        "metallic": 0.05,
        "doubleSided": False,
    },
]


def create_blender_materials() -> dict[str, Any]:
    """Builds Blender Principled BSDF materials with packed PBR texture nodes."""
    mat_map: dict[str, Any] = {}
    if not HAS_BPY:
        return mat_map

    for spec in MATERIAL_SPECS:
        mat = bpy.data.materials.new(name=spec["name"])
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        bsdf = nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = spec["baseColor"]
        bsdf.inputs["Roughness"].default_value = spec["roughness"]
        bsdf.inputs["Metallic"].default_value = spec["metallic"]

        if spec.get("alphaMode") == "BLEND":
            bsdf.inputs["Alpha"].default_value = spec["baseColor"][3]
            mat.blend_method = "BLEND"

        if "albedo" in spec:
            img_path = PBR_DIR / spec["albedo"]
            if img_path.exists():
                tex = nodes.new("ShaderNodeTexImage")
                tex.image = bpy.data.images.load(str(img_path))
                tex.image.colorspace_settings.name = "sRGB"
                links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

        if "roughness_map" in spec:
            r_path = PBR_DIR / spec["roughness_map"]
            if r_path.exists():
                rtex = nodes.new("ShaderNodeTexImage")
                rtex.image = bpy.data.images.load(str(r_path))
                rtex.image.colorspace_settings.name = "Non-Color"
                links.new(rtex.outputs["Color"], bsdf.inputs["Roughness"])

        if "bump_map" in spec:
            b_path = PBR_DIR / spec["bump_map"]
            if b_path.exists():
                btex = nodes.new("ShaderNodeTexImage")
                btex.image = bpy.data.images.load(str(b_path))
                btex.image.colorspace_settings.name = "Non-Color"
                bump = nodes.new("ShaderNodeBump")
                bump.inputs["Strength"].default_value = 0.25
                links.new(btex.outputs["Color"], bump.inputs["Height"])
                links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

        mat_map[spec["name"]] = mat
    return mat_map
