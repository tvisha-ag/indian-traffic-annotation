#!/usr/bin/env python3
"""Draw the AI pre-labels with an index number so the human review pass can
refer to a candidate as e.g. "relabel #7 to auto_rickshaw" or "drop #3".

Writes work/preview/ov_<key>.jpg (large) and work/preview/ovsheet_N.jpg
(2x2 contact sheets).

Run: python3 tools/overlay_prelabels.py
"""
from __future__ import annotations

import json
import math
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, "work")
PREVIEW = os.path.join(WORK, "preview")
PHOTOS = os.path.join(ROOT, "photos")

CLASSES = ["car", "two_wheeler", "auto_rickshaw", "bus", "truck", "pedestrian", "traffic_sign"]
COLORS = [(66, 163, 255), (255, 196, 61), (255, 92, 92), (150, 111, 214), (255, 140, 40), (60, 220, 170), (255, 79, 163)]
FONT = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 20)
SMALL = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 15)


def main():
    os.makedirs(PREVIEW, exist_ok=True)
    det = json.load(open(os.path.join(WORK, "detections_raw.json")))["images"]
    keys = sorted(det)
    for k in keys:
        info = det[k]
        im = Image.open(os.path.join(PHOTOS, info["photo"])).convert("RGB")
        W, H = im.size
        rw, rh = info["width"], info["height"]
        d = ImageDraw.Draw(im)
        for i, p in enumerate(info["prelabels"]):
            x1, y1, x2, y2 = [p["xyxy"][0] / rw * W, p["xyxy"][1] / rh * H, p["xyxy"][2] / rw * W, p["xyxy"][3] / rh * H]
            col = COLORS[p["cls"]]
            d.rectangle([x1, y1, x2, y2], outline=col, width=3)
            label = f'{i}:{CLASSES[p["cls"]][:5]}'
            tw = d.textlength(label, font=SMALL)
            ty = max(0, y1 - 17)
            d.rectangle([x1, ty, x1 + tw + 6, ty + 17], fill=col)
            d.text((x1 + 3, ty - 1), label, fill=(10, 12, 11), font=SMALL)
        im.save(os.path.join(PREVIEW, f"ov_{k}.jpg"), quality=90)

    cols, rows, cw = 2, 2, 780
    for s in range(math.ceil(len(keys) / (cols * rows))):
        batch = keys[s * cols * rows:(s + 1) * cols * rows]
        tiles = []
        for k in batch:
            im = Image.open(os.path.join(PREVIEW, f"ov_{k}.jpg"))
            im = im.resize((cw, round(im.height * cw / im.width)), Image.LANCZOS)
            tiles.append((k, im))
        ch = max(t[1].height for t in tiles) + 30
        sheet = Image.new("RGB", (cols * cw, rows * ch), (16, 18, 17))
        d = ImageDraw.Draw(sheet)
        for i, (k, im) in enumerate(tiles):
            x, y = (i % cols) * cw, (i // cols) * ch + 28
            d.text((x + 6, y - 25), k, fill=(255, 255, 255), font=FONT)
            sheet.paste(im, (x, y))
        sheet.save(os.path.join(PREVIEW, f"ovsheet_{s + 1}.jpg"), quality=88)
        print("sheet", s + 1, len(batch))


if __name__ == "__main__":
    main()
