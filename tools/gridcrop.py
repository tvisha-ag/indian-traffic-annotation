#!/usr/bin/env python3
"""Zoomed, grid-labelled crop viewer used to place manual privacy boxes.

Usage: python3 tools/gridcrop.py out.jpg key:x1,y1,x2,y2 ...
Crop coordinates are fractions of the photo (0..1). The grid labels are in
percent of the FULL photo, so a face seen at x=58,y=47 is written as
[0.56, 0.44, 0.60, 0.50] in work/manual_redactions.json.
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHOTOS = os.path.join(ROOT, "photos")
FONT = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 18)
SMALL = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 12)


def main():
    out_path = sys.argv[1]
    specs = []
    for arg in sys.argv[2:]:
        key, coords = arg.split(":")
        specs.append((key, [float(v) for v in coords.split(",")]))
    tiles = []
    for key, (fx1, fy1, fx2, fy2) in specs:
        im = Image.open(os.path.join(PHOTOS, key + ".jpg")).convert("RGB")
        w, h = im.size
        box = (int(fx1 * w), int(fy1 * h), int(fx2 * w), int(fy2 * h))
        crop = im.crop(box)
        scale = 700 / crop.width
        crop = crop.resize((700, int(crop.height * scale)), Image.LANCZOS)
        d = ImageDraw.Draw(crop, "RGBA")
        for p in range(0, 101, 2):
            gx = p / 100 * w
            gy = p / 100 * h
            if box[0] <= gx <= box[2]:
                x = (gx - box[0]) * scale
                major = p % 10 == 0
                d.line([(x, 0), (x, crop.height)], fill=(255, 255, 0, 170 if major else 70), width=2 if major else 1)
                if major:
                    d.text((x + 2, 2), str(p), fill=(255, 255, 0, 255), font=SMALL)
            if box[1] <= gy <= box[3]:
                y = (gy - box[1]) * scale
                major = p % 10 == 0
                d.line([(0, y), (crop.width, y)], fill=(0, 255, 255, 170 if major else 70), width=2 if major else 1)
                if major:
                    d.text((2, y + 1), str(p), fill=(0, 255, 255, 255), font=SMALL)
        tiles.append((key, fx1, fy1, crop))
    cw = 700
    th = max(t[3].height for t in tiles) + 30
    sheet = Image.new("RGB", (cw * 2, th * ((len(tiles) + 1) // 2)), (15, 18, 17))
    d = ImageDraw.Draw(sheet)
    for i, (key, fx1, fy1, crop) in enumerate(tiles):
        x, y = (i % 2) * cw, (i // 2) * th + 28
        d.text((x + 6, y - 24), f"{key}  x{fx1:.2f}- y{fy1:.2f}-", fill=(255, 255, 255), font=FONT)
        sheet.paste(crop, (x, y))
    sheet.save(out_path, quality=88)
    print(out_path, sheet.size)


if __name__ == "__main__":
    main()
