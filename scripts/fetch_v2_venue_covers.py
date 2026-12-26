#!/usr/bin/env python3
"""
Fetches real, licensed Wikimedia Commons / Wikipedia photographs for all 13 PickMyView V2
stadiums and prepares lean 800x420 RGB JPEG cover images under public/stadium-covers/.
Zero AI-generated images are used.
"""

from __future__ import annotations

import io
import json
import time
from pathlib import Path
from typing import Any

import requests
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
REFS_DIR = ROOT / "public" / "stadium-references"
COVERS_DIR = ROOT / "public" / "stadium-covers"
TARGET_SIZE = (800, 420)
USER_AGENT = "PickMyViewV2/1.0 (https://pickmyview.local; contact@pickmyview.local)"

ORIGINAL_FIVE = [
    ("narendra-modi-stadium", "Narendra Modi Stadium"),
    ("wankhede-stadium", "Wankhede Stadium"),
    ("m-chinnaswamy-stadium", "M. Chinnaswamy Stadium"),
    ("eden-gardens", "Eden Gardens"),
    ("ma-chidambaram-stadium", "M. A. Chidambaram Stadium"),
]

EXPANSION_EIGHT = [
    (
        "arun-jaitley-stadium",
        "Arun Jaitley Stadium",
        ["Arun Jaitley Cricket Stadium", "Feroz Shah Kotla Ground", "Feroz Shah Kotla"],
        ["Arun Jaitley Stadium Delhi", "Feroz Shah Kotla Stadium"],
    ),
    (
        "rajiv-gandhi-stadium",
        "Rajiv Gandhi Intl Stadium",
        ["Rajiv Gandhi International Cricket Stadium", "Uppal Stadium Hyderabad"],
        ["Rajiv Gandhi International Cricket Stadium Hyderabad", "Uppal cricket stadium"],
    ),
    (
        "ekana-stadium",
        "BRSABV Ekana Cricket Stadium",
        ["Ekana Cricket Stadium", "Bharat Ratna Shri Atal Bihari Vajpayee Ekana Cricket Stadium"],
        ["Ekana Cricket Stadium Lucknow", "Atal Bihari Vajpayee Ekana Cricket Stadium"],
    ),
    (
        "sawai-mansingh-stadium",
        "Sawai Mansingh Stadium",
        ["Sawai Mansingh Stadium"],
        ["Sawai Mansingh Stadium Jaipur cricket"],
    ),
    (
        "mullanpur-stadium",
        "Maharaja Yadavindra Singh Stadium",
        [
            "Maharaja Yadavindra Singh International Cricket Stadium",
            "Mullanpur Cricket Stadium",
            "PCA New Stadium Mullanpur",
        ],
        ["Maharaja Yadavindra Singh International Cricket Stadium", "Mullanpur cricket stadium"],
    ),
    (
        "hpca-stadium",
        "HPCA Stadium",
        ["Himachal Pradesh Cricket Association Stadium", "HPCA Stadium Dharamsala"],
        ["Himachal Pradesh Cricket Association Stadium", "HPCA Stadium Dharamshala"],
    ),
    (
        "barsapara-stadium",
        "Barsapara Cricket Stadium",
        ["ACA Stadium, Guwahati", "Dr. Bhupen Hazarika Cricket Stadium", "Barsapara Cricket Stadium"],
        ["Barsapara Cricket Stadium Guwahati", "ACA Stadium Guwahati"],
    ),
    (
        "aca-vdca-stadium",
        "Dr. Y.S.R. ACA-VDCA Stadium",
        [
            "Dr. Y.S. Rajasekhara Reddy ACA-VDCA Cricket Stadium",
            "ACA-VDCA Cricket Stadium",
            "Visakhapatnam cricket stadium",
        ],
        ["ACA-VDCA Cricket Stadium Visakhapatnam", "VDCA stadium Vizag"],
    ),
]


def make_session() -> requests.Session:
    s = requests.Session()
    s.headers.update({"User-Agent": USER_AGENT})
    return s


def save_cover_from_bytes(raw: bytes, out_path: Path) -> tuple[int, int, int]:
    with Image.open(io.BytesIO(raw)) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        fitted = ImageOps.fit(im, TARGET_SIZE, Image.Resampling.LANCZOS, centering=(0.5, 0.52))
        out_path.parent.mkdir(parents=True, exist_ok=True)
        fitted.save(out_path, format="JPEG", quality=82, optimize=True, progressive=True)
        return fitted.size[0], fitted.size[1], out_path.stat().st_size


def copy_best_original_ref(slug: str, name: str) -> dict[str, Any] | None:
    sdir = REFS_DIR / slug
    if not sdir.exists():
        return None
    candidates = sorted(p for p in sdir.glob("ref-*.jpg") if p.stat().st_size > 25_000)
    if not candidates:
        return None

    best_path = candidates[0]
    best_score = -1.0
    for p in candidates[:4]:
        try:
            with Image.open(p) as im:
                w, h = im.size
                ratio = w / max(1, h)
                # Prefer landscape photos close to 800/420 (~1.9) with high resolution
                score = (1.0 / (1.0 + abs(ratio - 1.75))) * min(w, 1600)
                if score > best_score:
                    best_score = score
                    best_path = p
        except Exception:
            continue

    raw = best_path.read_bytes()
    out_path = COVERS_DIR / f"{slug}.jpg"
    w, h, size_b = save_cover_from_bytes(raw, out_path)

    attribution: dict[str, Any] = {
        "slug": slug,
        "name": name,
        "source": "wikimedia-commons-local-ref",
        "localRef": str(best_path.relative_to(ROOT)),
        "width": w,
        "height": h,
        "bytes": size_b,
    }
    credits_file = sdir / "credits.json"
    if credits_file.exists():
        try:
            cdata = json.loads(credits_file.read_text(encoding="utf-8"))
            items = cdata if isinstance(cdata, list) else cdata.get("images", [])
            for item in items:
                if best_path.name in json.dumps(item):
                    attribution["title"] = item.get("title") or item.get("fileName")
                    attribution["author"] = item.get("author") or item.get("artist")
                    attribution["license"] = item.get("license")
                    attribution["url"] = item.get("url") or item.get("sourceUrl")
                    break
        except Exception:
            pass
    return attribution


def fetch_json_with_retry(session: requests.Session, url: str, params: dict[str, Any]) -> dict[str, Any] | None:
    for attempt in range(3):
        try:
            r = session.get(url, params=params, timeout=20)
            if r.status_code == 429:
                wait = 2.0 * (attempt + 1)
                print(f"    429 rate limited, sleeping {wait:.1f}s...")
                time.sleep(wait)
                continue
            r.raise_for_status()
            return r.json()
        except Exception as exc:
            if attempt == 2:
                print(f"    API failed for {url}: {exc}")
                return None
            time.sleep(1.5 * (attempt + 1))
    return None


def download_bytes_with_retry(session: requests.Session, url: str) -> bytes | None:
    for attempt in range(3):
        try:
            r = session.get(url, timeout=25)
            if r.status_code == 429:
                time.sleep(2.5 * (attempt + 1))
                continue
            r.raise_for_status()
            if len(r.content) < 12_000:
                return None
            return r.content
        except Exception:
            time.sleep(1.5 * (attempt + 1))
    return None


def is_usable_photo_title(title: str) -> bool:
    low = title.lower()
    if any(bad in low for bad in (".svg", ".png", ".gif", "logo", "map", "flag", "locator", "diagram", "plan", "coat_of_arms", "emblem")):
        return False
    return low.endswith((".jpg", ".jpeg", ".webp"))


def try_wikipedia_pageimage(session: requests.Session, titles: list[str]) -> tuple[bytes, dict[str, Any]] | None:
    for title in titles:
        data = fetch_json_with_retry(
            session,
            "https://en.wikipedia.org/w/api.php",
            {
                "action": "query",
                "format": "json",
                "redirects": "1",
                "titles": title,
                "prop": "pageimages|info",
                "piprop": "thumbnail|original|name",
                "pithumbsize": "1280",
                "inprop": "url",
            },
        )
        if not data:
            continue
        pages = data.get("query", {}).get("pages", {})
        for page in pages.values():
            if "missing" in page:
                continue
            img_name = page.get("pageimage", "")
            thumb = page.get("thumbnail", {})
            thumb_url = thumb.get("source")
            if not thumb_url or not is_usable_photo_title(img_name or thumb_url):
                continue
            w = thumb.get("width", 0)
            h = thumb.get("height", 0)
            if w and h and w / h < 0.85:
                # Skip very narrow portrait shots
                continue
            raw = download_bytes_with_retry(session, thumb_url)
            if raw:
                return raw, {
                    "source": "wikipedia-pageimage",
                    "title": img_name,
                    "article": page.get("title"),
                    "url": page.get("fullurl"),
                    "imageUrl": thumb_url,
                }
        time.sleep(0.35)
    return None


def try_commons_search(session: requests.Session, queries: list[str]) -> tuple[bytes, dict[str, Any]] | None:
    for q in queries:
        data = fetch_json_with_retry(
            session,
            "https://commons.wikimedia.org/w/api.php",
            {
                "action": "query",
                "format": "json",
                "generator": "search",
                "gsrnamespace": "6",
                "gsrsearch": q,
                "gsrlimit": "8",
                "prop": "imageinfo",
                "iiprop": "url|size|mime|extmetadata",
                "iiurlwidth": "1280",
            },
        )
        if not data:
            continue
        pages = list(data.get("query", {}).get("pages", {}).values())
        # Prefer wider landscape JPGs with larger dimensions
        scored: list[tuple[float, dict[str, Any], dict[str, Any]]] = []
        for p in pages:
            title = p.get("title", "")
            if not is_usable_photo_title(title):
                continue
            ii_list = p.get("imageinfo", [])
            if not ii_list:
                continue
            ii = ii_list[0]
            mime = ii.get("mime", "")
            if mime not in ("image/jpeg", "image/webp"):
                continue
            w = ii.get("width", 0)
            h = ii.get("height", 0)
            if w < 600 or h < 350:
                continue
            ratio = w / max(1, h)
            if ratio < 1.05 or ratio > 2.6:
                continue
            turl = ii.get("thumburl") or ii.get("url")
            if not turl:
                continue
            score = (1.0 / (1.0 + abs(ratio - 1.75))) * min(w, 2000)
            scored.append((score, p, ii))

        scored.sort(key=lambda x: x[0], reverse=True)
        for _, p, ii in scored[:3]:
            turl = ii.get("thumburl") or ii.get("url")
            raw = download_bytes_with_retry(session, turl)
            if raw:
                ext = ii.get("extmetadata", {})
                return raw, {
                    "source": "wikimedia-commons-search",
                    "title": p.get("title"),
                    "author": ext.get("Artist", {}).get("value"),
                    "license": ext.get("LicenseShortName", {}).get("value"),
                    "url": ii.get("descriptionurl"),
                    "imageUrl": turl,
                }
        time.sleep(0.45)
    return None


def main():
    COVERS_DIR.mkdir(parents=True, exist_ok=True)
    credits_path = COVERS_DIR / "credits.json"
    credits: dict[str, Any] = {}
    if credits_path.exists():
        try:
            credits = json.loads(credits_path.read_text(encoding="utf-8"))
        except Exception:
            credits = {}

    print("1) Preparing covers for original 5 stadiums from local Wikimedia references...")
    for slug, name in ORIGINAL_FIVE:
        out = COVERS_DIR / f"{slug}.jpg"
        info = copy_best_original_ref(slug, name)
        if info:
            credits[slug] = info
            print(f"  [OK] {slug}.jpg ({info['bytes'] / 1024:.1f} KB) <- {info['localRef']}")
        else:
            print(f"  [MISS] {slug} local ref not found")

    print("\n2) Fetching real Wikimedia/Wikipedia photos for 8 expansion stadiums...")
    session = make_session()
    missing: list[str] = []
    for slug, name, wp_titles, commons_queries in EXPANSION_EIGHT:
        out = COVERS_DIR / f"{slug}.jpg"
        if out.exists() and out.stat().st_size > 15_000 and slug in credits and credits[slug].get("source") != "missing":
            print(f"  [CACHED] {slug}.jpg ({out.stat().st_size / 1024:.1f} KB)")
            continue
        print(f"  Fetching {name} ({slug})...")
        result = try_wikipedia_pageimage(session, wp_titles)
        if not result:
            result = try_commons_search(session, commons_queries)
        if result:
            raw, meta = result
            w, h, size_b = save_cover_from_bytes(raw, out)
            credits[slug] = {
                "slug": slug,
                "name": name,
                "width": w,
                "height": h,
                "bytes": size_b,
                **meta,
            }
            print(f"  [OK] {slug}.jpg ({size_b / 1024:.1f} KB) <- {meta['source']}: {meta.get('title')}")
        else:
            missing.append(slug)
            credits[slug] = {"slug": slug, "name": name, "source": "missing"}
            print(f"  [MISS] {slug} (will fallback to real 3D WebGL render capture)")
        time.sleep(0.5)

    credits_path.write_text(json.dumps(credits, indent=2), encoding="utf-8")

    total_kb = sum(p.stat().st_size for p in COVERS_DIR.glob("*.jpg")) / 1024.0
    print(f"\nDone. Total cover images: {len(list(COVERS_DIR.glob('*.jpg')))}/13 | Total size: {total_kb:.1f} KB")
    if missing:
        print(f"Missing slugs needing 3D WebGL fallback: {missing}")


if __name__ == "__main__":
    main()
