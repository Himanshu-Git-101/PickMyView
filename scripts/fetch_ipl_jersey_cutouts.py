#!/usr/bin/env python3
"""
Step 1: Fetches hitting official BCCI/IPL 1024x1024 RGBA transparent jersey cutout PNGs
from documents.iplt20.com/ipl/IPLHeadshot2025/ (with 2026 check) and builds a numbered
visual verification grid at tmp/v2-banners-verify/headshot_id_grid.png so every player's
face and exact IPL jersey can be visually confirmed before saving final team cutouts.
"""

from __future__ import annotations

import concurrent.futures
import io
import json
import sys
from pathlib import Path

import requests
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / "tmp" / "v2-banners-verify" / "headshots_cache"
GRID_PATH = ROOT / "tmp" / "v2-banners-verify" / "headshot_id_grid.png"
OUT_CUTOUTS = ROOT / "public" / "ipl-assets" / "cutouts"
FINAL_SHEET = ROOT / "tmp" / "v2-banners-verify" / "verified_10_cutouts.png"

HEADERS = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"}

# Initial curated candidate IDs covering all 10 IPL franchises' captains & icons
INITIAL_IDS = [
    2, 6, 9, 12, 17, 18, 19, 33, 44, 54, 57, 62, 63,
    102, 110, 136, 156, 164, 189, 190, 203, 258, 597,
]


def fetch_one(pid: int, year: str = "2025") -> tuple[int, str, bytes | None]:
    cache_file = CACHE_DIR / f"{year}_{pid}.png"
    if cache_file.exists() and cache_file.stat().st_size > 20_000:
        return pid, year, cache_file.read_bytes()
    url = f"https://documents.iplt20.com/ipl/IPLHeadshot{year}/{pid}.png"
    try:
        r = requests.get(url, headers=HEADERS, timeout=14)
        if r.status_code == 200 and len(r.content) > 20_000:
            CACHE_DIR.mkdir(parents=True, exist_ok=True)
            cache_file.write_bytes(r.content)
            return pid, year, r.content
    except Exception:
        pass
    return pid, year, None


def build_grid(ids: list[int], year: str = "2025"):
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    GRID_PATH.parent.mkdir(parents=True, exist_ok=True)

    hits: list[tuple[int, bytes]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        futs = [pool.submit(fetch_one, pid, year) for pid in ids]
        for fut in concurrent.futures.as_completed(futs):
            pid, _, raw = fut.result()
            if raw:
                hits.append((pid, raw))

    hits.sort(key=lambda x: x[0])
    print(f"Downloaded {len(hits)}/{len(ids)} cutouts for year {year}: {[p for p, _ in hits]}")

    cols = 6
    rows = max(1, (len(hits) + cols - 1) // cols)
    cw, ch = 220, 260
    sheet = Image.new("RGB", (cols * cw, rows * ch + 36), (26, 30, 38))
    draw = ImageDraw.Draw(sheet)
    draw.text((14, 10), f"BCCI IPLHeadshot{year} Transparent Cutouts — Visual ID Grid ({len(hits)} players)", fill=(255, 255, 255))

    for idx, (pid, raw) in enumerate(hits):
        c, r = idx % cols, idx // cols
        x0, y0 = c * cw, 36 + r * ch
        draw.rectangle([x0 + 4, y0 + 4, x0 + cw - 4, y0 + ch - 4], fill=(44, 52, 66))
        with Image.open(io.BytesIO(raw)) as im:
            rgba = im.convert("RGBA")
            rgba.thumbnail((cw - 16, ch - 44), Image.Resampling.LANCZOS)
            bg = Image.new("RGBA", (cw - 8, ch - 36), (52, 60, 74, 255))
            bx = (bg.width - rgba.width) // 2
            by = bg.height - rgba.height
            bg.paste(rgba, (bx, by), rgba)
            sheet.paste(bg.convert("RGB"), (x0 + 4, y0 + 4))
        draw.rectangle([x0 + 4, y0 + ch - 32, x0 + cw - 4, y0 + ch - 4], fill=(17, 19, 24))
        draw.text((x0 + 12, y0 + ch - 24), f"ID: {pid}", fill=(255, 230, 120))

    sheet.save(GRID_PATH)
    print(f"Saved grid -> {GRID_PATH}")


def fetch_url(url: str, cache_name: str) -> bytes | None:
    cache_file = CACHE_DIR / cache_name
    if cache_file.exists() and cache_file.stat().st_size > 20_000:
        return cache_file.read_bytes()
    try:
        r = requests.get(url, headers=HEADERS, timeout=20)
        if r.status_code == 200 and "image/png" in (r.headers.get("Content-Type") or "") and len(r.content) > 20_000:
            CACHE_DIR.mkdir(parents=True, exist_ok=True)
            cache_file.write_bytes(r.content)
            return r.content
    except Exception:
        pass
    return None


def export_verified(mapping_json: str, sheet_name: str = "verified_2027_captains.png"):
    """
    Exports verified 10-team cutouts trimmed cleanly to public/ipl-assets/cutouts/<code>.png.
    Supports both {"id": 6, "year": "2025", "name": "..."} and {"url": "https://...", "name": "..."}.
    """
    mapping = json.loads(mapping_json)
    OUT_CUTOUTS.mkdir(parents=True, exist_ok=True)
    sheet_path = ROOT / "tmp" / "v2-banners-verify" / sheet_name
    sheet_path.parent.mkdir(parents=True, exist_ok=True)

    credits_path = ROOT / "public" / "ipl-assets" / "credits.json"
    credits: dict = {}
    if credits_path.exists():
        try:
            credits = json.loads(credits_path.read_text(encoding="utf-8"))
        except Exception:
            credits = {}
    credits["cutouts_2027"] = {}

    logos_dir = ROOT / "public" / "ipl-assets" / "logos"
    cols, rows = 5, 2
    cw, ch = 260, 320
    sheet = Image.new("RGB", (cols * cw, rows * ch + 40), (22, 26, 34))
    draw = ImageDraw.Draw(sheet)
    draw.text((16, 12), "Verified Official TATA IPL 2027 Captains — Transparent Jersey Cutouts + Logos", fill=(255, 255, 255))

    order = ["mi", "csk", "rcb", "gt", "kkr", "srh", "dc", "rr", "pbks", "lsg"]
    for idx, code in enumerate(order):
        info = mapping[code]
        name = info["name"]
        if "url" in info:
            src_url = info["url"]
            raw = fetch_url(src_url, f"2027_{code}.png")
            src_label = "8903"
        else:
            pid = int(info["id"])
            year = str(info.get("year", "2025"))
            src_url = f"https://documents.iplt20.com/ipl/IPLHeadshot{year}/{pid}.png"
            _, _, raw = fetch_one(pid, year)
            src_label = f"{year}/{pid}"
        if not raw:
            raise RuntimeError(f"Failed to fetch {code} ({name}) from {src_url}")
        with Image.open(io.BytesIO(raw)) as im:
            rgba = im.convert("RGBA")
            # Trim empty transparent padding while keeping clean bottom anchor
            bbox = rgba.getbbox()
            if bbox:
                x0, y0, x1, y1 = bbox
                pad_x = int((x1 - x0) * 0.04)
                pad_t = int((y1 - y0) * 0.03)
                rgba = rgba.crop((max(0, x0 - pad_x), max(0, y0 - pad_t), min(rgba.width, x1 + pad_x), y1))
            rgba.thumbnail((600, 680), Image.Resampling.LANCZOS)
            out_path = OUT_CUTOUTS / f"{code}.png"
            rgba.save(out_path, format="PNG", optimize=True)
            credits["cutouts_2027"][code] = {
                "captain": name,
                "sourceUrl": src_url,
                "width": rgba.width,
                "height": rgba.height,
                "bytes": out_path.stat().st_size,
            }
            print(f"  [SAVED] cutouts/{code}.png ({rgba.width}x{rgba.height}, {out_path.stat().st_size / 1024:.1f} KB) <- {src_label} ({name})")

            c, r = idx % cols, idx // cols
            tx, ty = c * cw, 40 + r * ch
            bg = Image.new("RGBA", (cw - 12, ch - 42), (42, 50, 64, 255))
            p_copy = rgba.copy()
            p_copy.thumbnail((cw - 24, ch - 52), Image.Resampling.LANCZOS)
            bg.paste(p_copy, ((bg.width - p_copy.width) // 2, bg.height - p_copy.height), p_copy)

            lp = logos_dir / f"{code}.png"
            if lp.exists():
                with Image.open(lp) as lim:
                    lim = lim.convert("RGBA")
                    lim.thumbnail((50, 50), Image.Resampling.LANCZOS)
                    badge = Image.new("RGBA", (58, 58), (255, 255, 255, 245))
                    badge.paste(lim, ((58 - lim.width) // 2, (58 - lim.height) // 2), lim)
                    bg.paste(badge, (8, 8), badge)

            sheet.paste(bg.convert("RGB"), (tx + 6, ty + 6))
            draw.rectangle([tx + 6, ty + ch - 36, tx + cw - 6, ty + ch - 6], fill=(17, 19, 24))
            draw.text((tx + 14, ty + ch - 26), f"{code.upper()} · {name}", fill=(255, 255, 255))

    credits_path.write_text(json.dumps(credits, indent=2), encoding="utf-8")
    sheet.save(sheet_path)
    print(f"Saved final 10-team sheet -> {sheet_path}")


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "--export":
        export_verified(sys.argv[2])
    else:
        year = sys.argv[1] if len(sys.argv) > 1 else "2025"
        build_grid(INITIAL_IDS, year)
