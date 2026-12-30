#!/usr/bin/env python3
"""Assemble the data + thumbnails used by the web dashboard.

Inputs : work/labels_report.json, work/selection.json, work/privacy_report.json,
         work/manual_redactions.json, work/review.json, work/detections_raw.json,
         check_out/report.json
Outputs: src/data/dataset.json, src/assets/frames/<key>.jpg (760 px wide thumbs)

Run: python3 tools/build_labels.py && python check_annotations.py ... && python3 tools/build_site.py
"""
from __future__ import annotations

import json
import os
import re

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, "work")
OUT_JSON = os.path.join(ROOT, "src", "data", "dataset.json")
THUMBS = os.path.join(ROOT, "src", "assets", "frames")
FINAL = os.path.join(ROOT, "photos_final")
THUMB_W = 760


def main():
    os.makedirs(THUMBS, exist_ok=True)
    report = json.load(open(os.path.join(WORK, "labels_report.json")))
    selection = {os.path.splitext(i["photo"])[0]: i for i in json.load(open(os.path.join(WORK, "selection.json")))}
    privacy = json.load(open(os.path.join(WORK, "privacy_report.json")))
    manual = json.load(open(os.path.join(WORK, "manual_redactions.json")))
    review = json.load(open(os.path.join(WORK, "review.json")))
    pre = json.load(open(os.path.join(WORK, "detections_raw.json")))["images"]
    checker = json.load(open(os.path.join(ROOT, "check_out", "report.json")))

    classes = report["classes"]
    frames = []
    review_totals = {"candidates": 0, "kept": 0, "relabelled": 0, "dropped": 0, "added": 0}
    for key in sorted(report["images"]):
        info = report["images"][key]
        spec = review.get(key, {})
        cand = len(pre[key]["prelabels"])
        kept = len(spec.get("keep", []))
        relabelled = len(spec.get("relabel", {}))
        added = len(spec.get("add", []))
        dropped = cand - kept
        if key in ("india_road_28", "india_road_29"):
            dropped = max(0, dropped)
        review_totals["candidates"] += cand
        review_totals["kept"] += kept
        review_totals["relabelled"] += relabelled
        review_totals["dropped"] += dropped
        review_totals["added"] += added
        names = [b["cls"] for b in info["boxes"]]
        groups = {}
        for i, name in enumerate(names):
            groups.setdefault(name, []).append(i)

        src = Image.open(os.path.join(FINAL, key + ".jpg")).convert("RGB")
        w, h = src.size
        src.thumbnail((THUMB_W, THUMB_W * 3), Image.LANCZOS)
        src.save(os.path.join(THUMBS, key + ".jpg"), "JPEG", quality=74, optimize=True, progressive=True)

        sel = selection[key]
        frames.append({
            "key": key,
            "index": int(key.rsplit("_", 1)[1]),
            "credit": {"photographer": sel.get("photographer"), "page": sel.get("page"), "pexelsId": sel.get("pexels_id")},
            "size": {"w": w, "h": h},
            "counts": info["counts"],
            "objects": len(info["boxes"]),
            "boxes": [{"c": b["cls"], "cx": b["cx"], "cy": b["cy"], "w": b["w"], "h": b["h"]} for b in info["boxes"]],
            "groups": {k: v for k, v in sorted(groups.items(), key=lambda kv: -len(kv[1]))},
            "crop": info["crop"],
            "privacy": {"faces": privacy.get(key, {}).get("faces", 0),
                        "plates": privacy.get(key, {}).get("plates", 0)},
            "review": {"candidates": cand, "kept": kept, "relabelled": relabelled, "dropped": dropped, "added": added},
        })

    for f in frames:
        src = os.path.join(THUMBS, f["key"] + ".jpg")
        if not os.path.exists(src):
            raise SystemExit(f"missing thumb {src}")

    classes_meta = []
    for i, name in enumerate(classes):
        classes_meta.append({
            "id": i, "name": name, "count": report["totals"][name],
            "images": sum(1 for f in frames if f["counts"][name] > 0),
        })

    data = {
        "name": "Indian Road Annotation Set",
        "release": "1.0",
        "classes": classes_meta,
        "totals": {
            "images": report["images_total"], "objects": report["objects_total"],
            "classes": len(classes), "errors": len(checker["errors"]), "warnings": len(checker["warnings"]),
            "facesBlurred": sum(f["privacy"]["faces"] for f in frames),
            "platesBlurred": sum(f["privacy"]["plates"] for f in frames),
        },
        "review": review_totals,
        "checker": {
            "boxes": checker["boxes"], "images": checker["images"], "labelFiles": checker["label_files"],
            "classCounts": checker["class_counts"], "errors": checker["errors"], "warnings": checker["warnings"],
            "infos": checker["infos"], "checkedImages": checker["checked_images"],
        },
        "frames": frames,
    }
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, "w") as fh:
        json.dump(data, fh, indent=1)
    size = sum(os.path.getsize(os.path.join(THUMBS, f["key"] + ".jpg")) for f in frames) / 1e6
    print(f"frames={len(frames)} objects={data['totals']['objects']} thumbs={size:.1f} MB")
    print("review", review_totals)
    print("totals", data["totals"])


if __name__ == "__main__":
    main()
