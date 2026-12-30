#!/usr/bin/env python3
"""Blur faces and number plates, then write the publishable photos.

Privacy regions come from tools/privacy_detect.py (tiled ONNX detectors) plus
optional manual boxes in work/manual_redactions.json:

    {"india_road_14": {"faces": [[x1,y1,x2,y2]], "plates": [[x1,y1,x2,y2]]}}

Manual boxes are fractions of image width/height (0..1). Regions are expanded
before blurring so that edges/hair do not survive around the blur.

Every run writes work/privacy_report.json with the count of blurred regions,
and work/preview/priv_*.jpg previews showing the blurred photo with the
redaction regions outlined, so the result can be checked by eye.

Run: python3 tools/anonymize.py [--previews]
"""
from __future__ import annotations

import argparse
import json
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw")
WORK = os.path.join(ROOT, "work")
PHOTOS = os.path.join(ROOT, "photos")
PREVIEW = os.path.join(WORK, "preview")
MAX_WIDTH = 1600


def load_extra():
    path = os.path.join(WORK, "manual_redactions.json")
    if os.path.exists(path):
        return json.load(open(path))
    return {}


def redact(img: Image.Image, faces, plates, extra_faces, extra_plates):
    """Return (blurred image, report) where regions are given in raw pixels."""
    w, h = img.size
    short = min(w, h)
    radius = max(7.0, short * 0.014)

    face_mask = Image.new("L", (w, h), 0)
    plate_mask = Image.new("L", (w, h), 0)
    df, dp = ImageDraw.Draw(face_mask), ImageDraw.Draw(plate_mask)

    face_boxes, plate_boxes = [], []
    for b in list(faces) + list(extra_faces):
        x1, y1, x2, y2 = b
        pad = 0.35 * max(x2 - x1, y2 - y1) + 6
        fb = (max(0, x1 - pad), max(0, y1 - pad * 0.8), min(w, x2 + pad), min(h, y2 + pad))
        face_boxes.append(fb)
        df.ellipse(fb, fill=255)
    for b in list(plates) + list(extra_plates):
        x1, y1, x2, y2 = b
        bw, bh = x2 - x1, y2 - y1
        pb = (max(0, x1 - 0.30 * bw), max(0, y1 - 0.70 * bh), min(w, x2 + 0.30 * bw), min(h, y2 + 0.70 * bh))
        plate_boxes.append(pb)
        dp.rounded_rectangle(pb, radius=max(3, int(bh * 0.35)), fill=255)

    blurred = img.filter(ImageFilter.GaussianBlur(radius * 1.5))
    # Feather the masks so the blur fades in instead of showing a hard patch.
    feather = ImageFilter.GaussianBlur(radius * 0.55)
    img.paste(blurred, (0, 0), face_mask.filter(feather))
    img.paste(blurred, (0, 0), plate_mask.filter(feather))
    return img, {"faces": len(face_boxes), "plates": len(plate_boxes), "face_boxes": face_boxes, "plate_boxes": plate_boxes}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--previews", action="store_true", help="write privacy previews to work/preview")
    args = ap.parse_args()

    selection = json.load(open(os.path.join(WORK, "selection.json")))
    det = json.load(open(os.path.join(WORK, "redactions.json")))
    extra = load_extra()
    os.makedirs(PHOTOS, exist_ok=True)
    if args.previews:
        os.makedirs(PREVIEW, exist_ok=True)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 20)

    report = {}
    for item in selection:
        key = os.path.splitext(item["photo"])[0]
        img = Image.open(os.path.join(RAW, item["raw"])).convert("RGB")
        w, h = img.size
        faces = [f["xyxy"] for f in det[key]["faces"]]
        plates = [p["xyxy"] for p in det[key]["plates"]]
        ex = extra.get(key, {})
        ex_faces = [[v[0] * w, v[1] * h, v[2] * w, v[3] * h] for v in ex.get("faces", [])]
        ex_plates = [[v[0] * w, v[1] * h, v[2] * w, v[3] * h] for v in ex.get("plates", [])]
        img, rep = redact(img, faces, plates, ex_faces, ex_plates)
        rep["manual_faces"] = len(ex_faces)
        rep["manual_plates"] = len(ex_plates)

        if img.width > MAX_WIDTH:
            nh = round(img.height * MAX_WIDTH / img.width)
            img = img.resize((MAX_WIDTH, nh), Image.LANCZOS)
        img.save(os.path.join(PHOTOS, item["photo"]), "JPEG", quality=88, optimize=True, progressive=True)
        report[key] = {"faces": rep["faces"], "plates": rep["plates"]}

        if args.previews:
            pv = img.copy()
            d = ImageDraw.Draw(pv)
            s = pv.width / w
            for b in rep["face_boxes"]:
                d.ellipse([v * s for v in b], outline=(255, 140, 0), width=4)
            for b in rep["plate_boxes"]:
                d.rectangle([v * s for v in b], outline=(0, 200, 255), width=4)
            d.rectangle([0, 0, pv.width, 34], fill=(15, 18, 17))
            d.text((10, 5), f"{key}: {rep['faces']} face(s), {rep['plates']} plate(s) blurred", fill=(255, 255, 255), font=font)
            pv.thumbnail((1100, 1100), Image.LANCZOS)
            pv.save(os.path.join(PREVIEW, f"priv_{key}.jpg"), quality=84)

    with open(os.path.join(WORK, "privacy_report.json"), "w") as fh:
        json.dump(report, fh, indent=1)
    total_f = sum(v["faces"] for v in report.values())
    total_p = sum(v["plates"] for v in report.values())
    print(f"wrote {len(selection)} photos to photos/ | blurred {total_f} faces + {total_p} plates")


if __name__ == "__main__":
    main()
