#!/usr/bin/env python3
"""Tiled face + number-plate detection for redaction.

Full-frame detection misses small faces and plates, so each photo is also cut
into four overlapping tiles and every tile is run through the same two ONNX
models. Boxes from all tiles are merged with NMS.

Output: work/redactions.json  {image_key: {"faces": [...], "plates": [...]}}
Boxes are in raw-image pixels.

Run: python3 tools/privacy_detect.py
"""
from __future__ import annotations

import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from prelabel import MODELS, RAW, ROOT, WORK, nms, run_single_class_yolo, run_ultraface, session  # noqa: E402

FACE_CONF = 0.40
PLATE_CONF = 0.15


def tiles_for(w: int, h: int, n: int = 3, overlap: float = 0.16):
    tw, th = w / n, h / n
    ox, oy = tw * overlap, th * overlap
    out = []
    for r in range(n):
        for c in range(n):
            out.append((max(0, c * tw - ox), max(0, r * th - oy), min(w, (c + 1) * tw + ox), min(h, (r + 1) * th + oy)))
    return out


def merge(boxes, thr):
    if not boxes:
        return []
    arr = np.array([b["xyxy"] for b in boxes], dtype=np.float32)
    scores = np.array([b["conf"] for b in boxes], dtype=np.float32)
    keep = nms(arr, scores, thr)
    return [boxes[i] for i in keep]


VEHICLE_CLASSES = {0, 1, 3, 4}  # car, two_wheeler, bus, truck in our label space


def near_vehicle(box, vehicles, margin=0.15) -> bool:
    """True if the box centre falls inside a detected vehicle box (padded)."""
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    for (vx1, vy1, vx2, vy2) in vehicles:
        mw, mh = (vx2 - vx1) * margin, (vy2 - vy1) * margin
        if vx1 - mw <= cx <= vx2 + mw and vy1 - mh <= cy <= vy2 + mh:
            return True
    return False


def skin_fraction(img: Image.Image, box) -> float:
    """Share of skin-coloured pixels in a box. Two classic rules are combined:
    a YCbCr chroma window and a loose RGB rule that also covers shadowed,
    darker skin. Leaves, brick and road texture mostly score ~0."""
    x1, y1, x2, y2 = [int(round(v)) for v in box]
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(img.width, x2), min(img.height, y2)
    if x2 - x1 < 3 or y2 - y1 < 3:
        return 0.0
    ycc = np.asarray(img.crop((x1, y1, x2, y2)).convert("YCbCr"), dtype=np.int16)
    y, cb, cr = ycc[..., 0], ycc[..., 1], ycc[..., 2]
    rule1 = (y > 30) & (cb >= 70) & (cb <= 137) & (cr >= 128) & (cr <= 185)
    rgb = np.asarray(img.crop((x1, y1, x2, y2)).convert("RGB"), dtype=np.int16)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    rule2 = (r > 45) & (g > 20) & (b > 8) & (r >= g + 5) & (r >= b + 8) & (r - b <= 130)
    return float((rule1 | rule2).mean())


def face_ok(f, w, h, img: Image.Image) -> bool:
    """Keep a candidate when it is face-shaped and there is skin inside it.
    Strong detections need little skin; weak/small ones need more, which is
    what removes leaf, banner and road-texture false positives."""
    x1, y1, x2, y2 = f["xyxy"]
    bw, bh = x2 - x1, y2 - y1
    if bh <= 0 or bw <= 0:
        return False
    aspect = bw / bh
    if not (0.58 <= aspect <= 1.42):
        return False
    if x1 < -0.05 * w or y1 < -0.05 * h:
        return False
    area = bw * bh / (w * h)
    if area > 0.03 or area < 0.00004:
        return False
    skin = skin_fraction(img, f["xyxy"])
    conf = f["conf"]
    if conf >= 0.88 and skin >= 0.08:
        return True
    if conf >= 0.55 and skin >= 0.22:
        return True
    if conf >= 0.42 and area >= 0.0012 and skin >= 0.12:
        return True
    if conf >= 0.45 and area >= 0.00008 and skin >= 0.80:
        return True
    return False


def plate_ok(p, w, h, vehicles) -> bool:
    """Plates are wide, small, confident-ish and sit on a detected vehicle.
    This removes sign boards, banners and road-texture false positives."""
    x1, y1, x2, y2 = p["xyxy"]
    bw, bh = x2 - x1, y2 - y1
    if bh <= 0 or bw <= 0:
        return False
    aspect = bw / bh
    if not (1.55 <= aspect <= 6.5):
        return False
    if bw / w > 0.16:
        return False
    if bw * bh / (w * h) > 0.02:
        return False
    if p["conf"] < 0.30:
        return False
    return near_vehicle(p["xyxy"], vehicles)


def main():
    selection = json.load(open(os.path.join(WORK, "selection.json")))
    pre = json.load(open(os.path.join(WORK, "detections_raw.json")))["images"]
    plate_sess = session(os.path.join(MODELS, "plate_yolov8n.onnx"))
    face_sess = session(os.path.join(MODELS, "version-RFB-320.onnx"))
    out = {}
    for i, item in enumerate(selection, 1):
        im = Image.open(os.path.join(RAW, item["raw"])).convert("RGB")
        w, h = im.size
        faces, plates = [], []
        regions = [(0, 0, w, h)] + tiles_for(w, h, 2) + tiles_for(w, h, 3)
        for (x0, y0, x1, y1) in regions:
            crop = im.crop((int(x0), int(y0), int(x1), int(y1)))
            for f in run_ultraface(face_sess, crop, FACE_CONF):
                bx = f["xyxy"]
                faces.append({"xyxy": [bx[0] + x0, bx[1] + y0, bx[2] + x0, bx[3] + y0], "conf": f["conf"]})
            for p in run_single_class_yolo(plate_sess, crop, PLATE_CONF):
                bx = p["xyxy"]
                plates.append({"xyxy": [bx[0] + x0, bx[1] + y0, bx[2] + x0, bx[3] + y0], "conf": p["conf"]})
        key = os.path.splitext(item["photo"])[0]
        vehicles = [p["xyxy"] for p in pre[key]["prelabels"] if p["cls"] in VEHICLE_CLASSES]
        merged_faces = merge(faces, 0.30)
        merged_plates = merge(plates, 0.35)
        kept_faces = [f for f in merged_faces if face_ok(f, w, h, im)]
        kept_plates = [p for p in merged_plates if plate_ok(p, w, h, vehicles)]
        out[key] = {
            "faces": kept_faces,
            "plates": kept_plates,
            "dropped": {"faces": len(merged_faces) - len(kept_faces), "plates": len(merged_plates) - len(kept_plates)},
        }
        print(
            f"[{i:02d}/{len(selection)}] {key}: {len(kept_faces)} face(s), {len(kept_plates)} plate(s) "
            f"(dropped {out[key]['dropped']['faces']}/{out[key]['dropped']['plates']} weak candidates)",
            flush=True,
        )
    with open(os.path.join(WORK, "redactions.json"), "w") as fh:
        json.dump(out, fh, indent=1)
    print("wrote work/redactions.json")


if __name__ == "__main__":
    main()
