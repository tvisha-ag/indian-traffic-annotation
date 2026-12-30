#!/usr/bin/env python3
"""Turn the AI pre-labels + human review decisions into the final YOLO export.

Pipeline for every photo
  1. The reviewer (human) worked on a *cropped* view of each photo. The crop
     removes irrelevant foreground/background and letterboxes the rest, so the
     exported frame is the same crop the reviewer checked.
  2. Candidate boxes come from work/detections_raw.json (raw photo pixels).
     work/review.json records, per image, which candidates to keep, which to
     re-label (almost always -> auto_rickshaw, which COCO does not know), which
     to drop, and which boxes to add by hand (traffic signs, missed vehicles).
  3. Boxes are mapped into the crop frame and written as YOLO
     "class cx cy w h" lines with coordinates normalised to 0..1.

Class order (fixed, matches check_annotations.py and dataset.yaml):
    0 car, 1 two_wheeler, 2 auto_rickshaw, 3 bus, 4 truck, 5 pedestrian,
    6 traffic_sign

Outputs
    labels/<key>.txt                 YOLO labels (one per exported frame)
    photos_final/<key>.jpg          exported frames (privacy-blurred photos)
    work/labels_report.json         counts + geometry per image, used by the
                                    web dashboard
    dataset/data/{images,labels}    YOLO dataset layout (images are the same
                                    frames, labels are the same files)
    dataset/dataset.yaml            dataset description
    dataset/data.yaml               Ultralytics-style alias

Run: python3 tools/build_labels.py
"""
from __future__ import annotations

import json
import os
import shutil
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, "work")
PHOTOS = os.path.join(ROOT, "photos")
LABELS = os.path.join(ROOT, "labels")
FINAL = os.path.join(ROOT, "photos_final")
DATASET = os.path.join(ROOT, "dataset", "data")

CLASSES = ["car", "two_wheeler", "auto_rickshaw", "bus", "truck", "pedestrian", "traffic_sign"]

# Reviewer crop per photo (fractions of the privacy-blurred photo: x1, y1, x2, y2).
# The crop is the annotation frame; it removes wide foreground roads and
# unlabelable far background so objects stay recognisable at 640 px.
CROPS = {
    "india_road_01": (0.00, 0.00, 1.00, 1.00),
    "india_road_02": (0.20, 0.36, 0.93, 0.72),
    "india_road_12": (0.00, 0.10, 1.00, 0.78),
    "india_road_16": (0.00, 0.70, 1.00, 1.00),
    "india_road_03": (0.02, 0.22, 1.00, 0.97),
    "india_road_04": (0.19, 0.56, 1.00, 1.00),
    "india_road_05": (0.16, 0.00, 1.00, 0.83),
    "india_road_06": (0.00, 0.34, 1.00, 1.00),
    "india_road_07": (0.00, 0.00, 1.00, 0.90),
    "india_road_08": (0.00, 0.00, 0.58, 1.00),
    "india_road_09": (0.00, 0.10, 1.00, 0.93),
    "india_road_10": (0.16, 0.38, 1.00, 0.86),
    "india_road_11": (0.00, 0.38, 1.00, 1.00),
    "india_road_12": (0.00, 0.12, 1.00, 0.80),
    "india_road_13": (0.12, 0.24, 0.80, 0.82),  # frame of the parked auto-rickshaw; distant guards stay out of the export
    "india_road_14": (0.00, 0.00, 1.00, 1.00),
    "india_road_15": (0.00, 0.26, 1.00, 0.68),
    "india_road_16": (0.00, 0.72, 1.00, 1.00),
    "india_road_17": (0.00, 0.00, 1.00, 1.00),
    "india_road_18": (0.00, 0.20, 1.00, 1.00),
    "india_road_19": (0.28, 0.10, 0.88, 0.98),
    "india_road_20": (0.14, 0.12, 0.90, 0.94),
    "india_road_21": (0.08, 0.10, 1.00, 0.78),
    "india_road_22": (0.00, 0.04, 1.00, 0.93),
    "india_road_23": (0.03, 0.28, 0.73, 0.78),
    "india_road_24": (0.07, 0.38, 0.94, 0.90),
    "india_road_25": (0.08, 0.46, 0.68, 0.96),
    "india_road_26": (0.06, 0.00, 1.00, 0.72),
    "india_road_27": (0.48, 0.05, 1.00, 0.92),
    "india_road_28": (0.10, 0.26, 0.98, 0.64),
    "india_road_29": (0.22, 0.08, 0.70, 0.70),
    "india_road_30": (0.06, 0.06, 1.00, 1.00),
}
MAX_SIDE = 1280


def clip01(v: float) -> float:
    return max(0.0, min(1.0, v))


def main():
    selection = {os.path.splitext(i["photo"])[0]: i for i in json.load(open(os.path.join(WORK, "selection.json")))}
    det = json.load(open(os.path.join(WORK, "detections_raw.json")))["images"]
    review = json.load(open(os.path.join(WORK, "review.json")))
    for d in (LABELS, FINAL, os.path.join(DATASET, "images"), os.path.join(DATASET, "labels")):
        os.makedirs(d, exist_ok=True)

    report = {"classes": CLASSES, "images": {}, "warnings": []}
    total = {c: 0 for c in CLASSES}

    for key in sorted(selection):
        info = det[key]
        src = Image.open(os.path.join(PHOTOS, info["photo"])).convert("RGB")
        W, H = src.size
        fx1, fy1, fx2, fy2 = CROPS[key]
        cw, ch = round((fx2 - fx1) * W), round((fy2 - fy1) * H)
        frame = src.crop((round(fx1 * W), round(fy1 * H), round(fx2 * W), round(fy2 * H)))
        # exported frame: keep it small enough for 640-px training, big enough to label
        render_scale = 1200.0 / cw
        cw_o, ch_o = round(cw * render_scale), round(ch * render_scale)
        if max(cw_o, ch_o) > MAX_SIDE:
            k = MAX_SIDE / max(cw_o, ch_o)
            cw_o, ch_o = round(cw_o * k), round(ch_o * k)
        render_scale = cw_o / cw
        frame = frame.resize((cw_o, ch_o), Image.LANCZOS)
        frame.save(os.path.join(FINAL, f"{key}.jpg"), "JPEG", quality=90, optimize=True, progressive=True)

        rw, rh = info["width"], info["height"]  # raw photo size (prelabels are in this space)
        raw_to_frame = render_scale * W / rw  # raw px -> exported frame px
        ox, oy = fx1 * rw, fy1 * rh  # crop origin in raw px

        spec = review.get(key, {})
        relabel = {int(k): v for k, v in spec.get("relabel", {}).items()}
        drop = set(spec.get("drop", []))
        keep = set(spec.get("keep", []))
        picks = []  # (cls, x1, y1, x2, y2) in raw photo px
        for i, p in enumerate(info["prelabels"]):
            if i in drop or i not in keep:
                continue
            # (kept candidates only)
            cls = relabel.get(i, p["cls"])
            cls_id = CLASSES.index(cls) if isinstance(cls, str) else cls
            picks.append((cls_id, *p["xyxy"], f"cand#{i}"))
        for add in spec.get("add", []):
            cls_name, a, b, c, d = add[0], *add[1:5]
            picks.append((CLASSES.index(cls_name), a * rw, b * rh, c * rw, d * rh, "manual"))

        boxes = []
        for cls_id, x1, y1, x2, y2, origin in picks:
            X1, Y1 = (x1 - ox) * raw_to_frame, (y1 - oy) * raw_to_frame
            X2, Y2 = (x2 - ox) * raw_to_frame, (y2 - oy) * raw_to_frame
            X1, X2 = clip01(X1 / cw_o), clip01(X2 / cw_o)
            Y1, Y2 = clip01(Y1 / ch_o), clip01(Y2 / ch_o)
            w, h = X2 - X1, Y2 - Y1
            if w < 0.006 or h < 0.006:
                report["warnings"].append(f"{key}: dropped {origin} box after crop clipping (too small)")
                continue
            if w * h > 0.80:
                report["warnings"].append(f"{key}: {origin} box covers {w * h:.0%} of the frame")
            boxes.append({
                "cls": cls_id,
                "cx": (X1 + X2) / 2, "cy": (Y1 + Y2) / 2, "w": w, "h": h,
                "x1": X1, "y1": Y1, "x2": X2, "y2": Y2, "origin": origin,
            })
        boxes.sort(key=lambda b: (b["cls"], b["cy"], b["cx"]))
        with open(os.path.join(LABELS, f"{key}.txt"), "w") as fh:
            for b in boxes:
                fh.write(f'{b["cls"]} {b["cx"]:.6f} {b["cy"]:.6f} {b["w"]:.6f} {b["h"]:.6f}\n')

        shutil.copyfile(os.path.join(FINAL, f"{key}.jpg"), os.path.join(DATASET, "images", f"{key}.jpg"))
        shutil.copyfile(os.path.join(LABELS, f"{key}.txt"), os.path.join(DATASET, "labels", f"{key}.txt"))

        counts = {c: 0 for c in CLASSES}
        for b in boxes:
            counts[CLASSES[b["cls"]]] += 1
            total[CLASSES[b["cls"]]] += 1
        report["images"][key] = {
            "photo": info["photo"],
            "source": selection[key],
            "width": cw_o, "height": ch_o,
            "crop": [fx1, fy1, fx2, fy2],
            "counts": counts,
            "boxes": [{"cls": CLASSES[b["cls"]], "cx": round(b["cx"], 5), "cy": round(b["cy"], 5),
                       "w": round(b["w"], 5), "h": round(b["h"], 5)} for b in boxes],
            "review": {
                "kept": sorted(keep - drop),
                "relabelled": {str(k): v for k, v in relabel.items()},
                "dropped": sorted(set(range(len(info["prelabels"]))) - (keep - drop)),
                "added": [a[0] for a in spec.get("add", [])],
            },
        }
        print(f"{key}: {len(boxes):2d} objects  " + " ".join(f"{c}={counts[c]}" for c in CLASSES if counts[c]))

    report["totals"] = total
    report["images_total"] = len(selection)
    report["objects_total"] = sum(total.values())
    with open(os.path.join(WORK, "labels_report.json"), "w") as fh:
        json.dump(report, fh, indent=1)

    yaml = (
        "# Indian Road Annotation Set - YOLO export\n"
        "path: ./data\n"
        "train: images\n"
        "val: images\n"
        f"nc: {len(CLASSES)}\n"
        "names:\n" + "".join(f"  {i}: {c}\n" for i, c in enumerate(CLASSES))
        + "# NOTE: all images are in train (no held-out split); val repeats train so\n"
        "# `yolo val` runs out of the box on this small set.\n"
    )
    for name in ("dataset.yaml", "data.yaml"):
        with open(os.path.join(ROOT, "dataset", name), "w") as fh:
            fh.write(yaml)
    print("\nTOTAL", report["objects_total"], total)
    if report["warnings"]:
        print("WARNINGS:")
        for w in report["warnings"]:
            print("  -", w)


if __name__ == "__main__":
    main()
