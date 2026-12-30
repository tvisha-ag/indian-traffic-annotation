#!/usr/bin/env python3
"""AI-assisted pre-labelling for the Indian road annotation set.

This is a *helper* for the human annotation pass, not the source of truth.
It runs three small ONNX models with onnxruntime + numpy + Pillow only:

  1. models/yolov10s.onnx (COCO, 80 classes)      -> candidate boxes for
     car / two_wheeler / bus / truck / pedestrian (auto_rickshaw and
     traffic_sign are added or corrected by hand during review, because COCO
     has no auto-rickshaw class).
  2. models/plate_yolov8n.onnx (open licence-plate detector, HF
     joker5914/yolov8n-license-plate)             -> number-plate regions that
     must be blurred before publication.
  3. models/version-RFB-320.onnx (UltraFace)       -> face regions that must be
     blurred before publication.

Output: work/detections_raw.json with every region in *raw* pixel coordinates.
The review rules in tools/build_labels.py then decide what becomes a label.

Run:  python3 tools/prelabel.py
"""
from __future__ import annotations

import json
import os
import sys
import time

import numpy as np
from PIL import Image

try:
    import onnxruntime as ort
except ImportError:  # pragma: no cover
    sys.exit("pip install onnxruntime numpy pillow")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, "models")
RAW = os.path.join(ROOT, "raw")
WORK = os.path.join(ROOT, "work")

# COCO class id -> our class id. Only classes that map cleanly are used.
# 0 car, 1 two_wheeler, 2 auto_rickshaw, 3 bus, 4 truck, 5 pedestrian, 6 traffic_sign
COCO_MAP = {2: 0, 3: 1, 5: 3, 7: 4, 0: 5}  # car, motorcycle, bus, truck, person
CLASS_NAMES = [
    "car",
    "two_wheeler",
    "auto_rickshaw",
    "bus",
    "truck",
    "pedestrian",
    "traffic_sign",
]

DET_CONF = 0.22  # deliberately low: the human pass removes the extra noise
PLATE_CONF = 0.25
FACE_CONF = 0.55


def session(path: str) -> ort.InferenceSession:
    opts = ort.SessionOptions()
    opts.log_severity_level = 3
    opts.intra_op_num_threads = 2
    return ort.InferenceSession(path, opts, providers=["CPUExecutionProvider"])


def letterbox(im: Image.Image, size: int = 640):
    """Resize keeping aspect ratio, pad with grey (114) to a square."""
    w, h = im.size
    r = min(size / w, size / h)
    nw, nh = int(round(w * r)), int(round(h * r))
    resized = im.resize((nw, nh), Image.BILINEAR)
    canvas = Image.new("RGB", (size, size), (114, 114, 114))
    px, py = (size - nw) // 2, (size - nh) // 2
    canvas.paste(resized, (px, py))
    arr = np.asarray(canvas, dtype=np.float32) / 255.0
    arr = arr.transpose(2, 0, 1)[None, ...]
    return np.ascontiguousarray(arr), r, px, py


def nms(boxes: np.ndarray, scores: np.ndarray, iou_thr: float = 0.45) -> list[int]:
    """Greedy non-maximum suppression; boxes are xyxy."""
    order = scores.argsort()[::-1]
    keep: list[int] = []
    while order.size:
        i = int(order[0])
        keep.append(i)
        if order.size == 1:
            break
        rest = order[1:]
        xx1 = np.maximum(boxes[i, 0], boxes[rest, 0])
        yy1 = np.maximum(boxes[i, 1], boxes[rest, 1])
        xx2 = np.minimum(boxes[i, 2], boxes[rest, 2])
        yy2 = np.minimum(boxes[i, 3], boxes[rest, 3])
        inter = np.clip(xx2 - xx1, 0, None) * np.clip(yy2 - yy1, 0, None)
        area_i = (boxes[i, 2] - boxes[i, 0]) * (boxes[i, 3] - boxes[i, 1])
        area_r = (boxes[rest, 2] - boxes[rest, 0]) * (boxes[rest, 3] - boxes[rest, 1])
        iou = inter / np.maximum(area_i + area_r - inter, 1e-9)
        order = rest[iou <= iou_thr]
    return keep


def run_yolov10(sess, im: Image.Image):
    """YOLOv10 ONNX: output0 = [1, 300, 6] -> x1,y1,x2,y2,score,class (letterbox px)."""
    w, h = im.size
    arr, r, px, py = letterbox(im, 640)
    out = sess.run(None, {sess.get_inputs()[0].name: arr})[0][0]
    rows = []
    for x1, y1, x2, y2, score, cls in out:
        if score < DET_CONF:
            continue
        cls = int(cls)
        if cls not in COCO_MAP:
            continue
        box = [
            float((x1 - px) / r),
            float((y1 - py) / r),
            float((x2 - px) / r),
            float((y2 - py) / r),
        ]
        box = [max(0.0, box[0]), max(0.0, box[1]), min(float(w), box[2]), min(float(h), box[3])]
        if box[2] - box[0] < 2 or box[3] - box[1] < 2:
            continue
        rows.append({"cls": COCO_MAP[cls], "xyxy": box, "conf": round(float(score), 3), "src": "coco"})
    return rows


def run_single_class_yolo(sess, im: Image.Image, conf_thr: float, iou_thr: float = 0.4):
    """YOLOv8 single-class ONNX: output0 = [1, 5, N] -> cx,cy,w,h,score (letterbox px)."""
    w, h = im.size
    arr, r, px, py = letterbox(im, 640)
    out = sess.run(None, {sess.get_inputs()[0].name: arr})[0][0]
    out = np.asarray(out)
    if out.shape[0] != 5:
        out = out.T  # be tolerant of layout
    scores = out[4, :]
    keep = scores >= conf_thr
    if not keep.any():
        return []
    cx, cy, bw, bh = out[0, keep], out[1, keep], out[2, keep], out[3, keep]
    boxes = np.stack(
        [(cx - bw / 2 - px) / r, (cy - bh / 2 - py) / r, (cx + bw / 2 - px) / r, (cy + bh / 2 - py) / r],
        axis=1,
    )
    boxes[:, [0, 2]] = np.clip(boxes[:, [0, 2]], 0, w)
    boxes[:, [1, 3]] = np.clip(boxes[:, [1, 3]], 0, h)
    idx = nms(boxes, scores[keep], iou_thr)
    return [
        {"xyxy": [round(float(v), 1) for v in boxes[i]], "conf": round(float(scores[keep][i]), 3)}
        for i in idx
    ]


def run_ultraface(sess, im: Image.Image, conf_thr: float = FACE_CONF):
    """UltraFace RFB-320. Input 240x320 RGB, (x-127)/128. Outputs are in input pixels."""
    w, h = im.size
    small = im.resize((320, 240), Image.BILINEAR)
    arr = (np.asarray(small, dtype=np.float32) - 127.0) / 128.0
    arr = arr.transpose(2, 0, 1)[None, ...]
    scores, boxes = sess.run(None, {sess.get_inputs()[0].name: np.ascontiguousarray(arr)})
    scores = np.asarray(scores).reshape(-1, 2)[:, 1]
    boxes = np.asarray(boxes).reshape(-1, 4).copy()
    if boxes.max() <= 1.5:  # normalised variant
        boxes[:, [0, 2]] *= 320.0
        boxes[:, [1, 3]] *= 240.0
    keep = scores >= conf_thr
    if not keep.any():
        return []
    b = boxes[keep]
    sx, sy = w / 320.0, h / 240.0
    b[:, [0, 2]] *= sx
    b[:, [1, 3]] *= sy
    b[:, [0, 2]] = np.clip(b[:, [0, 2]], 0, w)
    b[:, [1, 3]] = np.clip(b[:, [1, 3]], 0, h)
    idx = nms(b, scores[keep], 0.35)
    return [{"xyxy": [round(float(v), 1) for v in b[i]], "conf": round(float(scores[keep][i]), 3)} for i in idx]


def main():
    selected = json.load(open(os.path.join(WORK, "selection.json")))
    det_sess = session(os.path.join(MODELS, "yolov10s.onnx"))
    plate_sess = session(os.path.join(MODELS, "plate_yolov8n.onnx"))
    face_sess = session(os.path.join(MODELS, "version-RFB-320.onnx"))

    result = {"classes": CLASS_NAMES, "images": {}}
    t0 = time.time()
    for i, item in enumerate(selected, 1):
        src = os.path.join(RAW, item["raw"])
        im = Image.open(src).convert("RGB")
        w, h = im.size
        prelabels = run_yolov10(det_sess, im)
        plates = run_single_class_yolo(plate_sess, im, PLATE_CONF)
        faces = run_ultraface(face_sess, im)
        key = os.path.splitext(item["photo"])[0]
        result["images"][key] = {
            "photo": item["photo"],
            "raw": item["raw"],
            "width": w,
            "height": h,
            "prelabels": prelabels,
            "plates": plates,
            "faces": faces,
        }
        print(
            f"[{i:02d}/{len(selected)}] {key}: {len(prelabels)} prelabels, "
            f"{len(plates)} plate(s), {len(faces)} face(s)  ({time.time() - t0:.0f}s)",
            flush=True,
        )
    os.makedirs(WORK, exist_ok=True)
    with open(os.path.join(WORK, "detections_raw.json"), "w") as fh:
        json.dump(result, fh, indent=1)
    print("wrote work/detections_raw.json")


if __name__ == "__main__":
    main()
