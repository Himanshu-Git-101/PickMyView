#!/usr/bin/env python3
"""
PickMyView Local Python Resource Fetcher & PBR Texture Generator
1. Downloads public Wikimedia Commons stadium photos with compliant User-Agent & retry/backoff
   (and merges any local photos already in assets/stadium-refs/<slug>/ or public/stadium-references/<slug>/).
2. Writes attribution/license/source metadata to assets/stadium-refs/<slug>/manifest.json.
3. Builds PIL contact_sheet.png and ffmpeg reference_reel.mp4 (if ffmpeg/ffmpeg-static is available).
4. Generates high-resolution local PBR .png maps (albedo, roughness, bump) in assets/pbr-textures/.
"""

from __future__ import annotations

import json
import math
import os
import re
import shutil
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

import requests
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parent.parent
REFS_OUT = ROOT / "assets" / "stadium-refs"
PUBLIC_REFS = ROOT / "public" / "stadium-references"
PBR_OUT = ROOT / "assets" / "pbr-textures"

USER_AGENT = "PickMyViewStadiumBuilder/1.0 (local-dev@pickmyview.app)"

STADIUMS = [
    {
        "slug": "narendra-modi-stadium",
        "name": "Narendra Modi Stadium, Ahmedabad",
        "queries": ["Narendra Modi Stadium", "Motera Stadium"],
    },
    {
        "slug": "wankhede-stadium",
        "name": "Wankhede Stadium, Mumbai",
        "queries": ["Wankhede Stadium"],
    },
    {
        "slug": "m-chinnaswamy-stadium",
        "name": "M. Chinnaswamy Stadium, Bengaluru",
        "queries": ["M. Chinnaswamy Stadium", "Chinnaswamy Stadium"],
    },
    {
        "slug": "eden-gardens",
        "name": "Eden Gardens, Kolkata",
        "queries": ["Eden Gardens cricket", "Eden Gardens Kolkata"],
    },
    {
        "slug": "ma-chidambaram-stadium",
        "name": "M. A. Chidambaram Stadium, Chennai",
        "queries": ["M. A. Chidambaram Stadium", "Chepauk Stadium"],
    },
]


def strip_html(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", str(text or ""))).strip()


def find_ffmpeg() -> str | None:
    local_static = ROOT / "node_modules" / "ffmpeg-static" / "ffmpeg"
    if local_static.exists():
        return str(local_static)
    return shutil.which("ffmpeg")


def request_with_backoff(session: requests.Session, url: str, params=None, max_retries=4):
    delay = 1.0
    for attempt in range(max_retries):
        try:
            resp = session.get(url, params=params, timeout=20)
            if resp.status_code in (429, 500, 502, 503, 504):
                time.sleep(delay)
                delay *= 2
                continue
            resp.raise_for_status()
            return resp
        except requests.RequestException:
            if attempt == max_retries - 1:
                raise
            time.sleep(delay)
            delay *= 2
    raise RuntimeError(f"Failed after {max_retries} retries: {url}")


def fetch_wikimedia_for_stadium(session: requests.Session, stadium: dict, dest_dir: Path):
    dest_dir.mkdir(parents=True, exist_ok=True)
    manifest_entries = []
    downloaded_files = []

    # First check if public/stadium-references/<slug> already has downloaded Wikimedia refs + credits.json
    pub_dir = PUBLIC_REFS / stadium["slug"]
    pub_credits_path = pub_dir / "credits.json"
    if pub_credits_path.exists():
        try:
            pub_data = json.loads(pub_credits_path.read_text(encoding="utf-8"))
            for item in pub_data.get("images", []):
                src = pub_dir / item["fileName"]
                if src.exists():
                    dst = dest_dir / item["fileName"]
                    if not dst.exists():
                        shutil.copy2(src, dst)
                    downloaded_files.append(dst)
                    manifest_entries.append(item)
        except Exception:
            pass

    # If fewer than 4 images exist, query Wikimedia Commons API directly
    if len(downloaded_files) < 4:
        seen_ids = set()
        for q in stadium["queries"]:
            if len(downloaded_files) >= 6:
                break
            try:
                resp = request_with_backoff(
                    session,
                    "https://commons.wikimedia.org/w/api.php",
                    params={
                        "action": "query",
                        "format": "json",
                        "generator": "search",
                        "gsrnamespace": "6",
                        "gsrsearch": f"{q} filetype:bitmap",
                        "gsrlimit": "12",
                        "prop": "imageinfo",
                        "iiprop": "url|size|mime|extmetadata",
                        "iiurlwidth": "1600",
                    },
                )
                pages = resp.json().get("query", {}).get("pages", {}).values()
                for page in pages:
                    if len(downloaded_files) >= 6:
                        break
                    pid = page.get("pageid")
                    if pid in seen_ids:
                        continue
                    seen_ids.add(pid)
                    info = (page.get("imageinfo") or [None])[0]
                    if not info:
                        continue
                    mime = info.get("mime", "")
                    if not (mime.startswith("image/jpeg") or mime.startswith("image/png")):
                        continue
                    if info.get("width", 0) < 640:
                        continue
                    url = info.get("thumburl") or info.get("url")
                    ext = "png" if "png" in mime else "jpg"
                    fname = f"ref-{len(downloaded_files) + 1:02d}.{ext}"
                    dst = dest_dir / fname
                    img_resp = request_with_backoff(session, url)
                    dst.write_bytes(img_resp.content)
                    downloaded_files.append(dst)
                    meta = info.get("extmetadata") or {}
                    manifest_entries.append(
                        {
                            "fileName": fname,
                            "title": page.get("title", fname),
                            "author": strip_html(meta.get("Artist", {}).get("value", "Wikimedia Commons")),
                            "license": strip_html(meta.get("LicenseShortName", {}).get("value", "Wikimedia Commons")),
                            "sourceUrl": info.get("descriptionurl") or info.get("url"),
                        }
                    )
                    time.sleep(0.25)
            except Exception as exc:
                print(f"  [warn] Wikimedia query '{q}' skipped: {exc}")

    # Include any user-dropped local photos
    existing_names = {p.name for p in downloaded_files}
    for extra in sorted(dest_dir.iterdir()):
        if extra.suffix.lower() in (".jpg", ".jpeg", ".png") and extra.name not in existing_names and extra.name != "contact_sheet.png":
            downloaded_files.append(extra)
            manifest_entries.append(
                {
                    "fileName": extra.name,
                    "title": extra.stem,
                    "author": "Local User Reference",
                    "license": "Local Asset",
                    "sourceUrl": str(extra),
                }
            )

    manifest = {
        "stadiumSlug": stadium["slug"],
        "stadiumName": stadium["name"],
        "generatedAtIso": datetime.now(timezone.utc).isoformat(),
        "imageCount": len(manifest_entries),
        "images": manifest_entries,
    }
    (dest_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return downloaded_files


def build_contact_sheet(images: list[Path], out_path: Path, title: str):
    if not images:
        return
    tile_w, tile_h = 640, 360
    cols = min(3, len(images))
    rows = math.ceil(len(images) / cols)
    header_h = 44
    sheet = Image.new("RGB", (cols * tile_w, header_h + rows * tile_h), (28, 25, 23))
    draw = ImageDraw.Draw(sheet)
    draw.text((16, 14), f"PickMyView Architectural Reference Sheet | {title}", fill=(234, 229, 220))

    for idx, img_path in enumerate(images[:6]):
        try:
            with Image.open(img_path) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((tile_w - 8, tile_h - 8), Image.Resampling.LANCZOS)
                r = idx // cols
                c = idx % cols
                ox = c * tile_w + (tile_w - im.width) // 2
                oy = header_h + r * tile_h + (tile_h - im.height) // 2
                sheet.paste(im, (ox, oy))
        except Exception:
            continue

    sheet.save(out_path, format="PNG", optimize=True)


def build_reference_reel(images: list[Path], out_mp4: Path, ffmpeg_bin: str | None):
    if not images:
        return
    if not ffmpeg_bin:
        print("  [info] ffmpeg not installed; skipping reference_reel.mp4 generation.")
        return
    # Reuse already-stitched video if public/stadium-references has it, else stitch cleanly
    cmd = [ffmpeg_bin, "-y"]
    filters = []
    for i, img in enumerate(images[:6]):
        cmd += ["-loop", "1", "-t", "2.5", "-i", str(img)]
        filters.append(
            f"[{i}:v]scale=1280:720:force_original_aspect_ratio=decrease,"
            f"pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#1C1917,setsar=1,fps=24,format=yuv420p[v{i}]"
        )
    concat_in = "".join(f"[v{i}]" for i in range(min(6, len(images))))
    filters.append(f"{concat_in}concat=n={min(6, len(images))}:v=1:a=0[out]")
    cmd += [
        "-filter_complex",
        ";".join(filters),
        "-map",
        "[out]",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "24",
        "-movflags",
        "+faststart",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def generate_pbr_textures():
    PBR_OUT.mkdir(parents=True, exist_ok=True)
    size = 1024

    # 1. Bermuda Grass Radial Mowed Stripes (albedo, roughness, bump)
    turf_alb = Image.new("RGB", (size, size), (31, 107, 51))
    turf_rgh = Image.new("L", (size, size), 216)
    turf_bmp = Image.new("L", (size, size), 128)
    d_alb = ImageDraw.Draw(turf_alb)
    d_rgh = ImageDraw.Draw(turf_rgh)
    cx = cy = size // 2
    wedges = 36
    for i in range(wedges):
        a0 = i * (360 / wedges)
        a1 = (i + 1) * (360 / wedges)
        light = i % 2 == 0
        d_alb.pieslice([-64, -64, size + 64, size + 64], a0, a1, fill=(46, 134, 64) if light else (26, 94, 44))
        d_rgh.pieslice([-64, -64, size + 64, size + 64], a0, a1, fill=200 if light else 234)
    # Deterministic micro-grain
    px_alb = turf_alb.load()
    px_bmp = turf_bmp.load()
    for i in range(18000):
        x = int(abs(math.sin(i * 12.9898) * 43758.5453) % 1 * (size - 1))
        y = int(abs(math.sin(i * 78.233) * 43758.5453) % 1 * (size - 1))
        r, g, b = px_alb[x, y]
        delta = 6 if i % 2 == 0 else -6
        px_alb[x, y] = (max(0, min(255, r + delta)), max(0, min(255, g + delta)), max(0, min(255, b + delta)))
        px_bmp[x, y] = 108 + (i % 40)
    turf_alb.save(PBR_OUT / "bermuda_turf_albedo.png")
    turf_rgh.save(PBR_OUT / "bermuda_turf_roughness.png")
    turf_bmp.save(PBR_OUT / "bermuda_turf_bump.png")

    # 2. Rolled Cricket Pitch Clay (albedo, bump)
    pitch_alb = Image.new("RGB", (256, 1024), (204, 184, 144))
    pitch_bmp = Image.new("L", (256, 1024), 128)
    pa = pitch_alb.load()
    pb = pitch_bmp.load()
    for i in range(5000):
        x = int(abs(math.sin(i * 19.19) * 14321.1) % 1 * 255)
        y = int(abs(math.sin(i * 91.73) * 14321.1) % 1 * 1023)
        pa[x, y] = (182, 160, 122) if i % 2 == 0 else (216, 198, 162)
        pb[x, y] = 106 + (i % 44)
    pitch_alb.save(PBR_OUT / "pitch_clay_albedo.png")
    pitch_bmp.save(PBR_OUT / "pitch_clay_bump.png")

    # 3. Precast Concrete Risers (albedo, roughness, bump)
    conc_alb = Image.new("RGB", (512, 512), (82, 92, 104))
    conc_rgh = Image.new("L", (512, 512), 220)
    conc_bmp = Image.new("L", (512, 512), 128)
    dc = ImageDraw.Draw(conc_alb)
    db = ImageDraw.Draw(conc_bmp)
    for y in range(0, 512, 32):
        dc.rectangle([0, y, 512, y + 5], fill=(44, 52, 64))
        db.rectangle([0, y, 512, y + 5], fill=82)
    for x in range(0, 512, 128):
        dc.line([(x, 0), (x, 512)], fill=(54, 62, 74), width=2)
        db.line([(x, 0), (x, 512)], fill=92, width=2)
    conc_alb.save(PBR_OUT / "precast_concrete_albedo.png")
    conc_rgh.save(PBR_OUT / "precast_concrete_roughness.png")
    conc_bmp.save(PBR_OUT / "precast_concrete_bump.png")

    # 4. PTFE Membrane Weave (albedo, bump)
    ptfe_alb = Image.new("RGB", (512, 512), (244, 246, 249))
    ptfe_bmp = Image.new("L", (512, 512), 128)
    dp = ImageDraw.Draw(ptfe_alb)
    dpb = ImageDraw.Draw(ptfe_bmp)
    for y in range(0, 512, 64):
        dp.line([(0, y), (512, y)], fill=(208, 214, 224), width=3)
        dpb.line([(0, y), (512, y)], fill=90, width=3)
    ptfe_alb.save(PBR_OUT / "ptfe_membrane_albedo.png")
    ptfe_bmp.save(PBR_OUT / "ptfe_membrane_bump.png")

    # 5. Brushed Steel & Solar Glass
    steel_alb = Image.new("RGB", (256, 256), (186, 194, 204))
    steel_rgh = Image.new("L", (256, 256), 96)
    steel_alb.save(PBR_OUT / "brushed_steel_albedo.png")
    steel_rgh.save(PBR_OUT / "brushed_steel_roughness.png")

    solar_alb = Image.new("RGB", (256, 256), (18, 42, 76))
    ds = ImageDraw.Draw(solar_alb)
    for x in range(0, 256, 32):
        ds.line([(x, 0), (x, 256)], fill=(120, 152, 196), width=2)
    for y in range(0, 256, 32):
        ds.line([(0, y), (256, y)], fill=(120, 152, 196), width=2)
    solar_rgh = Image.new("L", (256, 256), 38)
    solar_alb.save(PBR_OUT / "solar_glass_albedo.png")
    solar_rgh.save(PBR_OUT / "solar_glass_roughness.png")


def main():
    REFS_OUT.mkdir(parents=True, exist_ok=True)
    ffmpeg_bin = find_ffmpeg()
    print(f"Preparing PickMyView local resources | ffmpeg: {ffmpeg_bin or 'not installed'}")

    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json"})

    for stadium in STADIUMS:
        print(f"-> {stadium['name']} ({stadium['slug']})")
        dest = REFS_OUT / stadium["slug"]
        imgs = fetch_wikimedia_for_stadium(session, stadium, dest)
        build_contact_sheet(imgs, dest / "contact_sheet.png", stadium["name"])
        build_reference_reel(imgs, dest / "reference_reel.mp4", ffmpeg_bin)
        print(f"   images={len(imgs)}, contact_sheet.png ok, reference_reel.mp4 {'ok' if ffmpeg_bin else 'skipped'}")

    print("-> Generating local PBR texture suite in assets/pbr-textures/...")
    generate_pbr_textures()
    print("Done! All local reference assets and PBR textures are ready.")


if __name__ == "__main__":
    main()
