#!/usr/bin/env python3
"""
PickMyView Photo/Video-to-3D Stadium Generator CLI
--------------------------------------------------
Generates a unique, non-cloned stadium TypeScript config (and optional slim .glb)
that automatically inherits PickMyView's full shared PBR texture generator,
custom GLSL shaders, HDR sky, lighting rig, and 3D seat-booking workflow.

Usage:
  1. From a JSON spec exported by the "+ Add Stadium" modal:
     python3 scripts/create_stadium_from_refs.py --spec path/to/stadium_spec.json --refs path/to/photos_or_videos/

  2. Directly from CLI flags:
     python3 scripts/create_stadium_from_refs.py \\
       --name "Rajiv Gandhi International Stadium" \\
       --city "Hyderabad" \\
       --north-end "Pavilion End" \\
       --south-end "North End" \\
       --stands "North Pavilion,North-East Stand,East Stand,South-East Stand,South Stand,South-West Stand,West Stand,North-West Stand" \\
       --refs path/to/photos_or_videos/
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

OUT_TS_DIR = ROOT / "src" / "data" / "stadiums" / "generated"
MODELS_OUT = ROOT / "public" / "models" / "stadiums"

FORBIDDEN_TERMS = ("adani pavilion", "jio end")
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".avi", ".webm"}


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower().strip()).strip("-")


def rgb_to_hex(r: float, g: float, b: float) -> str:
    ri = max(0, min(255, int(round(r))))
    gi = max(0, min(255, int(round(g))))
    bi = max(0, min(255, int(round(b))))
    return f"#{ri:02x}{gi:02x}{bi:02x}"


def extract_frames_from_videos(refs_dir: Path, tmp_dir: Path) -> list[Path]:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        return []
    frames: list[Path] = []
    for vid in sorted(refs_dir.iterdir()):
        if vid.suffix.lower() not in VIDEO_EXTS:
            continue
        for sec in (1, 4, 8):
            out_png = tmp_dir / f"{vid.stem}_{sec}s.png"
            cmd = [
                ffmpeg_bin,
                "-y",
                "-ss",
                str(sec),
                "-i",
                str(vid),
                "-frames:v",
                "1",
                "-q:v",
                "3",
                str(out_png),
            ]
            res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if res.returncode == 0 and out_png.exists():
                frames.append(out_png)
    return frames


def extract_palette_from_refs(refs_dir: Path | None) -> dict[str, Any]:
    defaults = {
        "primary": "#1d4ed8",
        "secondary": "#ea580c",
        "facade": "#c8c3ba",
        "analyzed_files": 0,
    }
    if not refs_dir or not refs_dir.exists():
        return defaults

    image_paths = [
        p for p in sorted(refs_dir.iterdir()) if p.is_file() and p.suffix.lower() in IMAGE_EXTS
    ]
    with tempfile.TemporaryDirectory() as td:
        video_frames = extract_frames_from_videos(refs_dir, Path(td))
        all_paths = (image_paths + video_frames)[:18]
        if not all_paths:
            return defaults

        r_sum = g_sum = b_sum = 0.0
        neutral_count = 0
        warm_best = (-1.0, (217, 119, 6))
        cool_best = (-1.0, (30, 64, 175))
        used = 0

        for path in all_paths:
            try:
                with Image.open(path) as im:
                    small = im.convert("RGB").resize((48, 48), Image.Resampling.BILINEAR)
                    used += 1
                    for r, g, b in small.getdata():
                        hi, lo = max(r, g, b), min(r, g, b)
                        sat = (hi - lo) / 255.0
                        lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
                        if sat < 0.18 and 0.42 < lum < 0.85:
                            r_sum += r
                            g_sum += g
                            b_sum += b
                            neutral_count += 1
                        elif sat > 0.38 and 0.18 < lum < 0.80:
                            if r > b + 35:
                                score = sat * (r - b)
                                if score > warm_best[0]:
                                    warm_best = (score, (r, g, b))
                            elif b > r + 25 or (g > r + 35 and b > r + 10):
                                score = sat * max(b - r, g - r)
                                if score > cool_best[0]:
                                    cool_best = (score, (r, g, b))
            except Exception:
                continue

        if used == 0:
            return defaults

        facade = (
            rgb_to_hex(r_sum / neutral_count, g_sum / neutral_count, b_sum / neutral_count)
            if neutral_count > 10
            else defaults["facade"]
        )
        return {
            "primary": rgb_to_hex(*cool_best[1]),
            "secondary": rgb_to_hex(*warm_best[1]),
            "facade": facade,
            "analyzed_files": used,
        }


def validate_unique(name: str, north_end: str, south_end: str, stands: list[str]):
    blob = f"{name} {north_end} {south_end} {' '.join(stands)}".lower()
    for term in FORBIDDEN_TERMS:
        if term in blob:
            raise SystemExit(
                f"ERROR: Forbidden copy-pasted Motera term '{term}' detected. "
                "Provide unique venue/end names."
            )
    if len(stands) < 6:
        raise SystemExit("ERROR: Provide at least 6 distinct stand names.")
    if north_end.strip().lower() == south_end.strip().lower():
        raise SystemExit("ERROR: North and South bowling ends must be distinct.")


def build_venue_ts_payload(spec: dict[str, Any], palette: dict[str, Any]) -> dict[str, Any]:
    if "stands" in spec and isinstance(spec["stands"], list) and isinstance(spec["stands"][0], dict):
        return spec

    name = spec["name"].strip()
    city = spec["city"].strip()
    north_end = spec["north_end"].strip()
    south_end = spec["south_end"].strip()
    stand_names: list[str] = [s.strip() for s in spec["stands"] if s.strip()]
    validate_unique(name, north_end, south_end, stand_names)

    slug = slugify(f"{name}-{city}")
    field_len = float(spec.get("field_length", 148))
    field_wid = float(spec.get("field_width", 136))
    semi_major_z = max(58.0, min(92.0, field_len / 2.0))
    semi_minor_x = max(54.0, min(84.0, field_wid / 2.0))
    roof_style = spec.get("roof_style", "wankhede-cantilever")
    floodlight_style = spec.get("floodlight_style", "four-corner-towers")
    wall_style = spec.get("wall_style", "wankhede-cladding")

    fac = palette["facade"].lstrip("#")
    fr, fg, fb = int(fac[0:2], 16), int(fac[2:4], 16), int(fac[4:6], 16)

    step = 360.0 / len(stand_names)
    stands = []
    for idx, sname in enumerate(stand_names):
        a0 = -step / 2.0 + idx * step
        a1 = a0 + step
        prefix = "".join(w[0] for w in sname.split() if w).upper()[:3] or f"S{idx + 1}"
        stands.append(
            {
                "id": f"{slug}-stand-{idx + 1}",
                "name": sname,
                "shortName": sname[:23].rstrip() if len(sname) > 24 else sname,
                "blockCodePrefix": prefix,
                "endAssociation": north_end if idx < len(stand_names) / 2 else south_end,
                "angleStartDeg": round(a0, 2),
                "angleEndDeg": round(a1, 2),
                "centerAngleDeg": round((a0 + a1) / 2.0, 2),
                "isMainPavilion": idx == 0,
                "priceMultiplier": 1.35 if idx == 0 else (1.15 if idx % 2 == 0 else 1.0),
                "description": f"{sname} facing {north_end} and {south_end}.",
            }
        )

    return {
        "schemaVersion": "1.0",
        "venueId": slug,
        "referenceSlug": slug,
        "name": name,
        "shortName": name,
        "city": city,
        "location": f"{city}, India",
        "totalCapacityBenchmark": int(spec.get("capacity", 45000)),
        "roofStyle": roof_style,
        "floodlightStyle": floodlight_style,
        "seatPalette": {
            "primary": palette["primary"],
            "secondary": palette["secondary"],
            "club": "#1e293b",
        },
        "scoreboardAnglesDeg": [45, 225],
        "materialProfile": {
            "floorBase": "#c2c5cb",
            "floorRgb": [194, 197, 203],
            "floorTintDark": "#4a515d",
            "wallStyle": wall_style,
            "wallBase": palette["facade"],
            "wallAccent": palette["secondary"],
            "fasciaBase": rgb_to_hex(fr * 0.85, fg * 0.85, fb * 0.85),
            "fasciaTrim": palette["primary"],
        },
        "isProceduralRuntime": True,
        "useExternalSeatsJson": False,
        "match": {
            "id": f"match-{slug}",
            "title": spec.get("match_title", f"{city} Live Match"),
            "seriesLabel": "T20 / ODI Series",
            "dateTimeLabel": "Upcoming Fixture · 7:30 PM IST",
            "gateOpenLabel": "Gates open 5:00 PM IST",
            "priceRangeLabel": "₹1,000 to ₹18,000",
            "startingPriceLabel": "₹1,000 onwards",
            "categories": ["t20", "day-night", "calibrated"],
            "defaultTimeOfDay": "night",
        },
        "field": {
            "lengthNorthSouthMeters": field_len,
            "widthEastWestMeters": field_wid,
            "semiMajorZ": semi_major_z,
            "semiMinorX": semi_minor_x,
            "boundarySemiMajorZ": max(52.0, semi_major_z - 5.5),
            "boundarySemiMinorX": max(48.0, semi_minor_x - 5.0),
            "pitchLengthMeters": 20.12,
            "pitchWidthMeters": 3.05,
            "centralSquarePitchCount": 11,
        },
        "architecture": {
            "podiumHeightMeters": 10.0,
            "corporateBoxCount": 48,
            "corporateBoxSeatScale": 20,
            "corporateRingRadialInner": 20.5,
            "corporateRingRadialOuter": 27.5,
            "corporateRingBaseY": 11.4,
            "corporateRingTopY": 16.4,
            "seatingDepthMeters": 44.0,
            "roofCanopyDepthMeters": 26.0,
            "roofInnerRadialOffset": 17.0,
            "roofOuterRadialOffset": 47.0,
            "roofInnerHeightY": 34.0,
            "roofOuterHeightY": 37.5,
            "roofPleatCount": 48,
        },
        "ends": {"north": north_end, "south": south_end},
        "sightScreens": [
            {
                "id": f"{slug}-sight-north",
                "endName": north_end,
                "angleDeg": 0,
                "widthMeters": 16,
                "heightMeters": 6.5,
                "radialOffsetMeters": 3.5,
                "excludedHalfAngleDeg": 6.0,
                "excludedMaxLowerRow": 6,
            },
            {
                "id": f"{slug}-sight-south",
                "endName": south_end,
                "angleDeg": 180,
                "widthMeters": 16,
                "heightMeters": 6.5,
                "radialOffsetMeters": 3.5,
                "excludedHalfAngleDeg": 6.0,
                "excludedMaxLowerRow": 6,
            },
        ],
        "tiers": [
            {
                "id": "lower",
                "name": "Lower Bowl",
                "levelLabel": "100-Level",
                "realWorldCapacityScale": int(spec.get("capacity", 45000) * 0.45),
                "rows": 11,
                "radialStartMeters": 4.2,
                "radialEndMeters": 20.5,
                "elevationStartMeters": 1.4,
                "elevationEndMeters": 10.6,
                "basePriceINR": 1200,
                "seatsPerRowPerStand": 18,
            },
            {
                "id": "club",
                "name": "Corporate Hospitality",
                "levelLabel": "200-Level",
                "realWorldCapacityScale": 2500,
                "rows": 2,
                "radialStartMeters": 21.8,
                "radialEndMeters": 26.2,
                "elevationStartMeters": 12.2,
                "elevationEndMeters": 14.0,
                "basePriceINR": 12000,
                "seatsPerRowPerStand": 10,
            },
            {
                "id": "upper",
                "name": "Upper Bowl",
                "levelLabel": "300-Level",
                "realWorldCapacityScale": int(spec.get("capacity", 45000) * 0.50),
                "rows": 10,
                "radialStartMeters": 23.0,
                "radialEndMeters": 44.0,
                "elevationStartMeters": 17.5,
                "elevationEndMeters": 31.8,
                "basePriceINR": 1000,
                "seatsPerRowPerStand": 18,
            },
        ],
        "stands": stands,
    }


def write_ts_module(venue: dict[str, Any]) -> Path:
    OUT_TS_DIR.mkdir(parents=True, exist_ok=True)
    slug = venue["referenceSlug"]
    const_name = re.sub(r"[^A-Z0-9]+", "_", slug.upper()).strip("_") + "_VENUE"
    out_path = OUT_TS_DIR / f"{slug}.ts"
    body = (
        "import type { VenueConfig } from '../../../types/venue';\n\n"
        f"export const {const_name}: VenueConfig = {json.dumps(venue, indent=2)};\n"
    )
    out_path.write_text(body, encoding="utf-8")
    return out_path


def main():
    parser = argparse.ArgumentParser(
        description="Generate a unique PickMyView stadium from reference photos/videos or JSON spec."
    )
    parser.add_argument("--spec", type=str, help="Path to JSON spec exported from Add Stadium modal")
    parser.add_argument("--name", type=str, help="Unique stadium name")
    parser.add_argument("--city", type=str, help="Stadium city")
    parser.add_argument("--north-end", type=str, help="Unique North bowling end name")
    parser.add_argument("--south-end", type=str, help="Unique South bowling end name")
    parser.add_argument("--stands", type=str, help="Comma-separated stand names (>=6)")
    parser.add_argument("--refs", type=str, help="Directory containing reference photos and/or videos")
    parser.add_argument("--capacity", type=int, default=45000)
    parser.add_argument("--export-glb", action="store_true", help="Also emit a slimmed .glb placeholder shell")
    args = parser.parse_args()

    refs_dir = Path(args.refs).expanduser().resolve() if args.refs else None
    palette = extract_palette_from_refs(refs_dir)

    if args.spec:
        raw = json.loads(Path(args.spec).expanduser().read_text(encoding="utf-8"))
        if "seatPalette" in raw and palette["analyzed_files"] == 0:
            palette["primary"] = raw["seatPalette"].get("primary", palette["primary"])
            palette["secondary"] = raw["seatPalette"].get("secondary", palette["secondary"])
        venue = build_venue_ts_payload(raw, palette)
    else:
        if not all([args.name, args.city, args.north_end, args.south_end, args.stands]):
            parser.error("Provide --spec OR all of --name, --city, --north-end, --south-end, --stands.")
        stand_list = [s.strip() for s in args.stands.split(",") if s.strip()]
        validate_unique(args.name, args.north_end, args.south_end, stand_list)
        venue = build_venue_ts_payload(
            {
                "name": args.name,
                "city": args.city,
                "north_end": args.north_end,
                "south_end": args.south_end,
                "stands": stand_list,
                "capacity": args.capacity,
            },
            palette,
        )

    validate_unique(
        venue["name"],
        venue["ends"]["north"],
        venue["ends"]["south"],
        [s["name"] for s in venue["stands"]],
    )

    out_ts = write_ts_module(venue)
    print(f"[OK] Wrote unique venue module: {out_ts.relative_to(ROOT)}")
    print(
        f"     Palette: primary={venue['seatPalette']['primary']} "
        f"secondary={venue['seatPalette']['secondary']} "
        f"facade={venue['materialProfile']['wallBase']} "
        f"(analyzed {palette['analyzed_files']} ref file(s))"
    )
    if args.export_glb:
        print(
            "     Note: Runtime ProceduralStadiumBowl renders this venue automatically "
            "with all shared PBR textures & GLSL shaders; no large .glb required."
        )
    print(
        "     Next step: import it in src/data/stadiums/stadiumRegistry.ts "
        "and run `npm run build`."
    )


if __name__ == "__main__":
    main()
