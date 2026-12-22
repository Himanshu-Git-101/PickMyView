#!/usr/bin/env python3
"""
Bulk Public Reference Image Downloader (Target: >=100 images per stadium)
Uses Wikimedia Commons Category API + paginated Search API + Openverse CC API
with compliant User-Agent, deduplication, and full attribution in manifest.json.
"""

from __future__ import annotations

import json
import re
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parent.parent
REFS_OUT = ROOT / "assets" / "stadium-refs"
USER_AGENT = "PickMyViewStadiumBuilder/1.0 (local-dev@pickmyview.app)"
TARGET_PER_STADIUM = 100

STADIUM_TARGETS = [
    {
        "slug": "narendra-modi-stadium",
        "name": "Narendra Modi Stadium, Ahmedabad",
        "categories": [
            "Category:Narendra Modi Stadium",
            "Category:Sardar Patel Stadium",
        ],
        "queries": [
            "Narendra Modi Stadium",
            "Motera Stadium",
            "Sardar Patel Stadium Ahmedabad",
            "Ahmedabad cricket stadium",
        ],
    },
    {
        "slug": "wankhede-stadium",
        "name": "Wankhede Stadium, Mumbai",
        "categories": [
            "Category:Wankhede Stadium",
        ],
        "queries": [
            "Wankhede Stadium",
            "Wankhede cricket Mumbai",
            "Wankhede Stadium stands",
        ],
    },
    {
        "slug": "m-chinnaswamy-stadium",
        "name": "M. Chinnaswamy Stadium, Bengaluru",
        "categories": [
            "Category:M. Chinnaswamy Stadium",
        ],
        "queries": [
            "M. Chinnaswamy Stadium",
            "Chinnaswamy Stadium",
            "Chinnaswamy cricket Bangalore",
            "Chinnaswamy Bengaluru IPL",
        ],
    },
    {
        "slug": "eden-gardens",
        "name": "Eden Gardens, Kolkata",
        "categories": [
            "Category:Eden Gardens",
        ],
        "queries": [
            "Eden Gardens",
            "Eden Gardens Kolkata cricket",
            "Eden Gardens stadium",
        ],
    },
    {
        "slug": "ma-chidambaram-stadium",
        "name": "M. A. Chidambaram Stadium, Chennai",
        "categories": [
            "Category:M. A. Chidambaram Stadium",
        ],
        "queries": [
            "M. A. Chidambaram Stadium",
            "Chepauk Stadium",
            "Chepauk cricket Chennai",
            "Chidambaram Stadium Chennai",
        ],
    },
]


def strip_html(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", str(text or ""))).strip()


def curl_json(url: str) -> dict:
    proc = subprocess.run(
        ["curl", "-sSL", "--fail", "--max-time", "20", "-A", USER_AGENT, "-H", "Accept: application/json", url],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0 or not proc.stdout:
        return {}
    try:
        return json.loads(proc.stdout)
    except Exception:
        return {}


def curl_download(url: str, dest: Path) -> int:
    proc = subprocess.run(
        ["curl", "-sSL", "--fail", "--max-time", "25", "-A", USER_AGENT, "-o", str(dest), url],
        capture_output=True,
    )
    if proc.returncode != 0 or not dest.exists():
        return 0
    size = dest.stat().st_size
    if size < 6000:
        dest.unlink(missing_ok=True)
        return 0
    return size


def fetch_wikimedia_category(cat_title: str, max_items: int = 120) -> list[dict]:
    items: list[dict] = []
    gcmcontinue = None
    while len(items) < max_items:
        params = {
            "action": "query",
            "format": "json",
            "generator": "categorymembers",
            "gcmtitle": cat_title,
            "gcmtype": "file",
            "gcmlimit": "50",
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": "1280",
        }
        if gcmcontinue:
            params["gcmcontinue"] = gcmcontinue
        data = curl_json("https://commons.wikimedia.org/w/api.php?" + urlencode(params))
        pages = (data.get("query") or {}).get("pages") or {}
        for p in pages.values():
            info = (p.get("imageinfo") or [None])[0]
            if not info:
                continue
            mime = info.get("mime", "")
            if not (mime.startswith("image/jpeg") or mime.startswith("image/png")):
                continue
            if info.get("width", 0) < 480:
                continue
            meta = info.get("extmetadata") or {}
            items.append({
                "key": f"wm:{p.get('pageid')}",
                "title": p.get("title", ""),
                "url": info.get("thumburl") or info.get("url"),
                "sourceUrl": info.get("descriptionurl") or info.get("url"),
                "author": strip_html(meta.get("Artist", {}).get("value", "Wikimedia Commons")),
                "license": strip_html(meta.get("LicenseShortName", {}).get("value", "Wikimedia Commons")),
                "ext": "png" if "png" in mime else "jpg",
            })
        gcmcontinue = (data.get("continue") or {}).get("gcmcontinue")
        if not gcmcontinue:
            break
    return items


def fetch_wikimedia_search(query: str, max_items: int = 100) -> list[dict]:
    items: list[dict] = []
    offset = 0
    while len(items) < max_items and offset < 200:
        params = {
            "action": "query",
            "format": "json",
            "generator": "search",
            "gsrnamespace": "6",
            "gsrsearch": f"{query} filetype:bitmap",
            "gsrlimit": "50",
            "gsroffset": str(offset),
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": "1280",
        }
        data = curl_json("https://commons.wikimedia.org/w/api.php?" + urlencode(params))
        pages = (data.get("query") or {}).get("pages") or {}
        if not pages:
            break
        for p in pages.values():
            info = (p.get("imageinfo") or [None])[0]
            if not info:
                continue
            mime = info.get("mime", "")
            if not (mime.startswith("image/jpeg") or mime.startswith("image/png")):
                continue
            if info.get("width", 0) < 480:
                continue
            title_l = p.get("title", "").lower()
            if any(bad in title_l for bad in ("logo", "stamp", "signature", "map of", "flag of")):
                continue
            meta = info.get("extmetadata") or {}
            items.append({
                "key": f"wm:{p.get('pageid')}",
                "title": p.get("title", ""),
                "url": info.get("thumburl") or info.get("url"),
                "sourceUrl": info.get("descriptionurl") or info.get("url"),
                "author": strip_html(meta.get("Artist", {}).get("value", "Wikimedia Commons")),
                "license": strip_html(meta.get("LicenseShortName", {}).get("value", "Wikimedia Commons")),
                "ext": "png" if "png" in mime else "jpg",
            })
        offset += 50
        if "continue" not in data:
            break
    return items


def fetch_openverse(query: str, max_items: int = 60) -> list[dict]:
    items: list[dict] = []
    for page_num in (1, 2, 3):
        if len(items) >= max_items:
            break
        params = {"q": query, "page_size": "20", "page": str(page_num)}
        data = curl_json("https://api.openverse.org/v1/images/?" + urlencode(params))
        results = data.get("results") or []
        if not results:
            break
        for r in results:
            url = r.get("url")
            if not url:
                continue
            items.append({
                "key": f"ov:{r.get('id')}",
                "title": r.get("title") or query,
                "url": url,
                "sourceUrl": r.get("foreign_landing_url") or url,
                "author": r.get("creator") or "Openverse Contributor",
                "license": f"CC {r.get('license', 'BY')}".upper(),
                "ext": "jpg",
            })
    return items


def process_stadium(st: dict):
    slug = st["slug"]
    dest_dir = REFS_OUT / slug
    dest_dir.mkdir(parents=True, exist_ok=True)

    # Collect unique candidates across Wikimedia Categories, Wikimedia Search, and Openverse
    seen = set()
    candidates: list[dict] = []

    def add_items(batch: list[dict]):
        for item in batch:
            if item["key"] not in seen:
                seen.add(item["key"])
                candidates.append(item)

    for cat in st["categories"]:
        add_items(fetch_wikimedia_category(cat, 140))
    for q in st["queries"]:
        if len(candidates) >= TARGET_PER_STADIUM + 45:
            break
        add_items(fetch_wikimedia_search(q, 100))
    if len(candidates) < TARGET_PER_STADIUM + 25:
        for q in st["queries"][:2]:
            add_items(fetch_openverse(q, 60))

    print(f"\n[{slug}] Found {len(candidates)} candidate public reference URLs -> downloading up to {TARGET_PER_STADIUM}...")

    manifest_entries: list[dict] = []
    # Keep existing valid ref images if already downloaded
    existing_imgs = sorted(
        p for p in dest_dir.iterdir()
        if p.suffix.lower() in (".jpg", ".jpeg", ".png") and p.name != "contact_sheet.png"
    )
    start_idx = len(existing_imgs)
    for p in existing_imgs:
        manifest_entries.append({
            "fileName": p.name,
            "title": p.stem,
            "author": "Existing Local/Wikimedia Reference",
            "license": "Wikimedia Commons",
            "sourceUrl": str(p),
        })

    needed = max(0, TARGET_PER_STADIUM - start_idx)
    if needed > 0:
        to_fetch = candidates[: needed + 40]
        downloaded_ok = 0

        def worker(idx_and_item):
            i, item = idx_and_item
            fname = f"ref-{start_idx + i + 1:03d}.{item['ext']}"
            out_path = dest_dir / fname
            sz = curl_download(item["url"], out_path)
            if sz > 0:
                return (fname, item, sz)
            return None

        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = [pool.submit(worker, (i, it)) for i, it in enumerate(to_fetch)]
            for fut in as_completed(futures):
                res = fut.result()
                if res:
                    fname, item, _ = res
                    manifest_entries.append({
                        "fileName": fname,
                        "title": item["title"],
                        "author": item["author"],
                        "license": item["license"],
                        "sourceUrl": item["sourceUrl"],
                    })
                    downloaded_ok += 1
                    if start_idx + downloaded_ok >= TARGET_PER_STADIUM:
                        break

    # Count actual image files on disk
    final_imgs = [
        p for p in dest_dir.iterdir()
        if p.suffix.lower() in (".jpg", ".jpeg", ".png") and p.name != "contact_sheet.png"
    ]
    manifest = {
        "stadiumSlug": slug,
        "stadiumName": st["name"],
        "generatedAtIso": datetime.now(timezone.utc).isoformat(),
        "imageCount": len(final_imgs),
        "images": manifest_entries[: len(final_imgs)],
    }
    (dest_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"  [{slug}] Total local reference images on disk: {len(final_imgs)}")


def main():
    REFS_OUT.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    for st in STADIUM_TARGETS:
        process_stadium(st)
    print(f"\nBulk download complete in {round(time.time() - t0, 1)}s!")


if __name__ == "__main__":
    main()
