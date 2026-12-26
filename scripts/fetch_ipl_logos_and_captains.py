#!/usr/bin/env python3
"""
Downloads all 10 official IPL team logos (transparent RGBA PNGs) and 10 real
captain / franchise icon portraits (head-and-shoulders top-weighted JPEGs)
from Wikipedia / Wikimedia Commons into public/ipl-assets/.
Also builds a diagnostic contact sheet at tmp/v2-rebuild-verify/ipl_assets_sheet.png.
"""

from __future__ import annotations

import io
import json
import time
from pathlib import Path
from typing import Any

import requests
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parent.parent
LOGOS_DIR = ROOT / "public" / "ipl-assets" / "logos"
CAPTAINS_DIR = ROOT / "public" / "ipl-assets" / "captains"
CREDITS_PATH = ROOT / "public" / "ipl-assets" / "credits.json"
SHEET_PATH = ROOT / "tmp" / "v2-rebuild-verify" / "ipl_assets_sheet.png"

USER_AGENT = "PickMyViewV2/1.0 (https://pickmyview.local; contact@pickmyview.local)"

TEAM_LOGOS: dict[str, str] = {
    "mi": "File:Mumbai Indians Logo.svg",
    "csk": "File:Chennai Super Kings Logo.svg",
    "rcb": "File:Royal Challengers Bengaluru Logo.svg",
    "gt": "File:Gujarat Titans Logo.svg",
    "kkr": "File:Kolkata Knight Riders Logo.svg",
    "srh": "File:Sunrisers Hyderabad Logo.svg",
    "dc": "File:Delhi Capitals.svg",
    "rr": "File:This is the logo for Rajasthan Royals, a cricket team playing in the Indian Premier League (IPL).svg",
    "pbks": "File:Punjab Kings Logo.svg",
    "lsg": "File:Lucknow Super Giants Logo.svg",
}

# (code_lower, display_name, wikipedia_title, crop_centering_xy)
TEAM_CAPTAINS: list[tuple[str, str, str, tuple[float, float]]] = [
    ("mi", "Hardik Pandya", "Hardik Pandya", (0.50, 0.14)),
    ("csk", "Ruturaj Gaikwad", "Ruturaj Gaikwad", (0.50, 0.14)),
    ("rcb", "Virat Kohli", "Virat Kohli", (0.50, 0.14)),
    ("gt", "Shubman Gill", "Shubman Gill", (0.50, 0.14)),
    ("kkr", "Ajinkya Rahane", "Ajinkya Rahane", (0.50, 0.14)),
    ("srh", "Pat Cummins", "Pat Cummins", (0.50, 0.14)),
    ("dc", "Axar Patel", "Axar Patel", (0.50, 0.14)),
    ("rr", "Sanju Samson", "Sanju Samson", (0.50, 0.14)),
    ("pbks", "Shreyas Iyer", "Shreyas Iyer", (0.50, 0.14)),
    ("lsg", "Rishabh Pant", "Rishabh Pant", (0.50, 0.14)),
]


def make_session() -> requests.Session:
    s = requests.Session()
    s.headers.update({"User-Agent": USER_AGENT})
    return s


def fetch_json_retry(s: requests.Session, url: str, params: dict[str, Any]) -> dict[str, Any] | None:
    for attempt in range(4):
        try:
            r = s.get(url, params=params, timeout=20)
            if r.status_code == 429:
                time.sleep(2.0 * (attempt + 1))
                continue
            r.raise_for_status()
            return r.json()
        except Exception as exc:
            if attempt == 3:
                print(f"  [ERR] JSON fetch failed: {exc}")
                return None
            time.sleep(1.5 * (attempt + 1))
    return None


def download_retry(s: requests.Session, url: str) -> bytes | None:
    for attempt in range(4):
        try:
            r = s.get(url, timeout=25)
            if r.status_code == 429:
                time.sleep(2.5 * (attempt + 1))
                continue
            r.raise_for_status()
            if len(r.content) < 1500:
                return None
            return r.content
        except Exception as exc:
            if attempt == 3:
                print(f"  [ERR] Download failed for {url}: {exc}")
                return None
            time.sleep(1.5 * (attempt + 1))
    return None


def save_logo_png(raw: bytes, out_path: Path) -> tuple[int, int, int]:
    with Image.open(io.BytesIO(raw)) as im:
        rgba = im.convert("RGBA")
        rgba.thumbnail((280, 280), Image.Resampling.LANCZOS)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        rgba.save(out_path, format="PNG", optimize=True)
        return rgba.size[0], rgba.size[1], out_path.stat().st_size


def save_captain_jpg(raw: bytes, out_path: Path, centering: tuple[float, float]) -> tuple[int, int, int]:
    with Image.open(io.BytesIO(raw)) as im:
        rgb = ImageOps.exif_transpose(im).convert("RGB")
        fitted = ImageOps.fit(rgb, (440, 520), Image.Resampling.LANCZOS, centering=centering)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        fitted.save(out_path, format="JPEG", quality=85, optimize=True, progressive=True)
        return fitted.size[0], fitted.size[1], out_path.stat().st_size


def build_contact_sheet():
    SHEET_PATH.parent.mkdir(parents=True, exist_ok=True)
    cols = 5
    cell_w, cell_h = 240, 320
    sheet = Image.new("RGB", (cols * cell_w, 2 * cell_h + 40), (24, 28, 36))
    draw = ImageDraw.Draw(sheet)
    draw.text((16, 12), "PickMyView V2 — Official IPL Team Logos & Captain Portraits Verification Sheet", fill=(245, 246, 248))

    for idx, (code, name, _, _) in enumerate(TEAM_CAPTAINS):
        col = idx % cols
        row = idx // cols
        x0 = col * cell_w
        y0 = 40 + row * cell_h

        # Captain portrait background
        cp = CAPTAINS_DIR / f"{code}.jpg"
        if cp.exists():
            with Image.open(cp) as cim:
                tile = ImageOps.fit(cim.convert("RGB"), (cell_w - 12, cell_h - 46), Image.Resampling.LANCZOS)
                sheet.paste(tile, (x0 + 6, y0 + 6))

        # Overlay logo badge in top-left corner
        lp = LOGOS_DIR / f"{code}.png"
        if lp.exists():
            with Image.open(lp) as lim:
                lim = lim.convert("RGBA")
                lim.thumbnail((56, 56), Image.Resampling.LANCZOS)
                badge = Image.new("RGBA", (64, 64), (255, 255, 255, 245))
                bx = (64 - lim.size[0]) // 2
                by = (64 - lim.size[1]) // 2
                badge.paste(lim, (bx, by), lim)
                sheet.paste(badge.convert("RGB"), (x0 + 12, y0 + 12))

        draw.rectangle([x0 + 6, y0 + cell_h - 36, x0 + cell_w - 6, y0 + cell_h - 6], fill=(17, 19, 24))
        draw.text((x0 + 14, y0 + cell_h - 27), f"{code.upper()} · {name}", fill=(255, 255, 255))

    sheet.save(SHEET_PATH)
    print(f"\nSaved verification sheet -> {SHEET_PATH}")


def main():
    LOGOS_DIR.mkdir(parents=True, exist_ok=True)
    CAPTAINS_DIR.mkdir(parents=True, exist_ok=True)
    s = make_session()
    credits: dict[str, Any] = {"logos": {}, "captains": {}}

    print("1) Downloading 10 official IPL team logos...")
    for code, file_title in TEAM_LOGOS.items():
        data = fetch_json_retry(
            s,
            "https://en.wikipedia.org/w/api.php",
            {
                "action": "query",
                "format": "json",
                "titles": file_title,
                "prop": "imageinfo",
                "iiprop": "url|size|mime",
                "iiurlwidth": "400",
            },
        )
        ok = False
        if data:
            for p in data.get("query", {}).get("pages", {}).values():
                ii = (p.get("imageinfo") or [{}])[0]
                turl = ii.get("thumburl") or ii.get("url")
                if turl:
                    raw = download_retry(s, turl)
                    if raw:
                        out = LOGOS_DIR / f"{code}.png"
                        w, h, b = save_logo_png(raw, out)
                        credits["logos"][code] = {
                            "fileTitle": file_title,
                            "sourceUrl": turl,
                            "width": w,
                            "height": h,
                            "bytes": b,
                        }
                        print(f"  [OK] logos/{code}.png ({w}x{h}, {b / 1024:.1f} KB)")
                        ok = True
                        break
        if not ok:
            print(f"  [MISS] logos/{code}.png")
        time.sleep(0.25)

    print("\n2) Downloading 10 real IPL captain / icon portraits...")
    for code, display_name, wp_title, centering in TEAM_CAPTAINS:
        data = fetch_json_retry(
            s,
            "https://en.wikipedia.org/w/api.php",
            {
                "action": "query",
                "format": "json",
                "redirects": "1",
                "titles": wp_title,
                "prop": "pageimages",
                "piprop": "thumbnail|original|name",
                "pithumbsize": "720",
            },
        )
        ok = False
        if data:
            for p in data.get("query", {}).get("pages", {}).values():
                th = p.get("thumbnail", {})
                turl = th.get("source")
                if turl:
                    raw = download_retry(s, turl)
                    if raw:
                        out = CAPTAINS_DIR / f"{code}.jpg"
                        w, h, b = save_captain_jpg(raw, out, centering)
                        credits["captains"][code] = {
                            "name": display_name,
                            "wikipediaTitle": p.get("title"),
                            "pageimage": p.get("pageimage"),
                            "sourceUrl": turl,
                            "centering": list(centering),
                            "width": w,
                            "height": h,
                            "bytes": b,
                        }
                        print(f"  [OK] captains/{code}.jpg ({display_name}, {b / 1024:.1f} KB) <- {p.get('pageimage')}")
                        ok = True
                        break
        if not ok:
            print(f"  [MISS] captains/{code}.jpg ({display_name})")
        time.sleep(0.25)

    CREDITS_PATH.write_text(json.dumps(credits, indent=2), encoding="utf-8")
    build_contact_sheet()

    logo_kb = sum(p.stat().st_size for p in LOGOS_DIR.glob("*.png")) / 1024.0
    cap_kb = sum(p.stat().st_size for p in CAPTAINS_DIR.glob("*.jpg")) / 1024.0
    print(f"Logos: {len(list(LOGOS_DIR.glob('*.png')))}/10 ({logo_kb:.1f} KB) | Captains: {len(list(CAPTAINS_DIR.glob('*.jpg')))}/10 ({cap_kb:.1f} KB)")


if __name__ == "__main__":
    main()
