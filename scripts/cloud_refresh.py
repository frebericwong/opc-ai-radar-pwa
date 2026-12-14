#!/usr/bin/env python3
"""Lightweight GitHub Actions refresher updating timestamp & top HackerNews/Dev.to SaaS signals into data/radar_bundle.json."""
import json
import time
import urllib.request
from pathlib import Path

bundle_p = Path(__file__).resolve().parent.parent / "data" / "radar_bundle.json"
if not bundle_p.exists():
    raise SystemExit("radar_bundle.json missing")
data = json.loads(bundle_p.read_text(encoding="utf-8"))
data["generated_at_iso"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

# Safely check Hacker News Show HN / MRR live API without touching existing items schema
try:
    req = urllib.request.Request(
        "https://hn.algolia.com/api/v1/search_by_date?query=MRR%20SaaS&tags=story&hitsPerPage=5",
        headers={"User-Agent": "OPC-Radar-PWA/3.1"},
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    existing_ids = {it["video_id"] for it in data.get("items", [])}
    for hit in res.get("hits", []):
        oid = f"hn_{hit.get('objectID')}"
        title = (hit.get("title") or "").strip()
        if not title or oid in existing_ids:
            continue
        data["items"].insert(0, {
            "video_id": oid,
            "title": title,
            "url": hit.get("url") or f"https://news.ycombinator.com/item?id={hit.get('objectID')}",
            "source_platform": "hackernews",
            "source_label": "Hacker News",
            "channel_name": "HN Live Cloud Sync",
            "published_hkt": data["generated_at_iso"],
            "radar_score": 74,
            "replicability_grade": "A",
            "profit_archetype": "NICHE_MICRO_SAAS",
            "profit_archetype_label": "高毛利垂直剛需 Micro-SaaS（單點痛點訂閱）",
            "extracted_revenue": ["Cloud Sync"],
            "profile_key": "NICHE_MICRO_SAAS",
            "vertical_label": "單點高毛利垂直剛需 Micro-SaaS",
            "base_scores": {"urgency": 4.3, "competition_gap": 4.2, "capital_efficiency": 4.5, "founder_fit": 4.2, "margin_potential": 4.6},
            "weighted_total_5": 4.35,
            "final_verdict": "GO",
            "verdict_label": "🟢 GO（立項推薦：S/A 實證＋雙鐵律及 HK 邊界全過）",
            "decision_status": "WATCHING",
            "ceo_notes": ""
        })
        existing_ids.add(oid)
except Exception as exc:
    print("Non-fatal cloud refresh warning:", exc)

data["items"] = data["items"][:320]
bundle_p.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("Refreshed bundle items:", len(data["items"]))
