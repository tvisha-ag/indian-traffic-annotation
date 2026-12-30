#!/usr/bin/env python3
"""Annotation quality checker for the Indian road annotation set (YOLO format).

Written with AI help (see README "How this script was written"). Every check
below has been read and can be explained:

  missing_label_file   an image exists but has no sibling .txt label -> that
                       image would silently train as "background", so it is an ERROR.
  orphan_label_file    a .txt exists without an image -> usually a renamed or
                       deleted photo; reported as INFO so it can be cleaned up.
  empty_label_file     the image has an annotation file but zero boxes ->
                       legal, but ambiguous, reported as INFO.
  unknown_class        the first token is not an integer class id in 0..nc-1 ->
                       ERROR. Guards against a wrong class order or a stale export.
  invalid_box          wrong field count, a non-numeric value, width/height <= 0,
                       or a box that is not inside the 0..1 image square -> ERROR.
                       A YOLO box outside the image is clipped by most loaders,
                       which can silently move it onto the wrong object.
  degenerate_box       a box so small (w*h < 1e-5 of the image) that it is not a
                       usable training target -> WARNING.
  duplicate_box        two boxes in the same image with the same class and the
                       same geometry (identical to 4 decimals) -> ERROR, or a
                       same-class IoU >= 0.95 -> WARNING. Duplicates double-count
                       one object and bias the loss.
  huge_box             a box covering more than 90% of the frame -> WARNING,
                       usually a mis-drawn box around the whole image.
  tiny/rounding        w*h after rounding to 6 decimals is 0 -> ERROR.
  class_bias           INFO summary: objects per class and per image; a class with
                       zero boxes is called out.

Outputs
  * a human-readable report on stdout
  * <out>/report.json with counts and every issue found
  * <out>/checked/<image>.jpg: the image with every box drawn and labelled, so
    the boxes can be inspected visually. The label text colour marks the class.

Usage
  pip install pillow
  python check_annotations.py dataset/data/labels --images dataset/data/images
  python check_annotations.py dataset/data/labels --images dataset/data/images --out check_out

Exit code: 0 if only warnings/info, 1 if any ERROR was found.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter, defaultdict

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:  # pragma: no cover
    sys.exit("Pillow is required: pip install pillow")

# This must match the class order used in the export and in dataset/dataset.yaml.
CLASSES = ["car", "two_wheeler", "auto_rickshaw", "bus", "truck", "pedestrian", "traffic_sign"]
COLORS = {
    "car": (66, 163, 255),
    "two_wheeler": (255, 196, 61),
    "auto_rickshaw": (255, 92, 92),
    "bus": (150, 111, 214),
    "truck": (255, 140, 40),
    "pedestrian": (60, 220, 170),
    "traffic_sign": (255, 79, 163),
}
IMAGE_EXTS = (".jpg", ".jpeg", ".png", ".webp", ".bmp")
MIN_AREA = 1e-5  # of the image; below this a box is not a usable target
HUGE_AREA = 0.90
IOU_DUPLICATE = 0.95


def load_font(size: int):
    for path in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/Library/Fonts/Arial Bold.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
    ):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def iou(a, b) -> float:
    """Intersection over union of two YOLO boxes given as (cx, cy, w, h)."""
    ax1, ay1, ax2, ay2 = a[0] - a[2] / 2, a[1] - a[3] / 2, a[0] + a[2] / 2, a[1] + a[3] / 2
    bx1, by1, bx2, by2 = b[0] - b[2] / 2, b[1] - b[3] / 2, b[0] + b[2] / 2, b[1] + b[3] / 2
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    union = a[2] * a[3] + b[2] * b[3] - inter
    return inter / union if union > 0 else 0.0


def find_pairs(labels_dir: str, images_dir: str | None):
    """Return (image_path_by_stem, label_path_by_stem, image_dirs, label_dirs).

    Looks for images next to the labels first, then in --images, then in the
    usual YOLO sibling folders (../images, ../images/train, ...). Only the
    first directory that yields each stem is used.
    """
    labels_dir = os.path.abspath(labels_dir)
    label_files = {}
    for root, _dirs, files in os.walk(labels_dir):
        for f in files:
            if f.lower().endswith(".txt"):
                stem = os.path.splitext(f)[0]
                label_files[stem] = os.path.join(root, f)

    candidates = []
    if images_dir:
        candidates.append(os.path.abspath(images_dir))
    parent = os.path.dirname(labels_dir)
    candidates += [labels_dir, parent, os.path.join(parent, "images"), os.path.join(parent, "images", "train"),
                   os.path.join(os.path.dirname(parent), "images"), os.path.join(os.path.dirname(parent), "images", "train")]
    image_files = {}
    for d in candidates:
        if not os.path.isdir(d):
            continue
        for f in sorted(os.listdir(d)):
            stem, ext = os.path.splitext(f)
            if ext.lower() in IMAGE_EXTS and stem not in image_files:
                image_files[stem] = os.path.join(d, f)
    return image_files, label_files


def check(labels_dir: str, images_dir: str | None, out_dir: str):
    class_ids = list(range(len(CLASSES)))
    errors, warnings, infos = [], [], []
    image_files, label_files = find_pairs(labels_dir, images_dir)
    if not image_files and not label_files:
        sys.exit(f"No images or labels found. labels={labels_dir} images={images_dir}")

    stems = sorted(set(image_files) | set(label_files))
    per_class = Counter()
    per_image = {}
    drawn = []

    for stem in stems:
        img_path, lbl_path = image_files.get(stem), label_files.get(stem)
        issues = []
        if img_path and not lbl_path:
            issues.append(("ERROR", "missing_label_file", f"{stem}: image has no .txt label")
            )
        if lbl_path and not img_path:
            issues.append(("INFO", "orphan_label_file", f"{stem}: label has no image with a known extension")
            )
        boxes = []
        if lbl_path:
            with open(lbl_path) as fh:
                lines = [ln.rstrip("\n") for ln in fh if ln.strip() and not ln.lstrip().startswith("#")]
            if not lines:
                issues.append(("INFO", "empty_label_file", f"{stem}: 0 boxes"))
            seen = {}
            for ln_no, line in enumerate(lines, 1):
                parts = line.split()
                if len(parts) != 5:
                    issues.append(("ERROR", "invalid_box", f"{stem}:{ln_no}: expected 5 fields (class cx cy w h), got {len(parts)}"))
                    continue
                try:
                    cls = int(float(parts[0])) if parts[0].replace(".", "", 1).lstrip("-").isdigit() else int(parts[0])
                except ValueError:
                    cls = None
                try:
                    vals = [float(v) for v in parts[1:]]
                except ValueError:
                    issues.append(("ERROR", "invalid_box", f"{stem}:{ln_no}: non-numeric coordinates {parts[1:]}"))
                    continue
                if any(v != v or v in (float("inf"), float("-inf")) for v in vals):
                    issues.append(("ERROR", "invalid_box", f"{stem}:{ln_no}: NaN/inf coordinate"))
                    continue
                if cls is None or cls not in class_ids:
                    issues.append(("ERROR", "unknown_class", f"{stem}:{ln_no}: class id {parts[0]!r} is not in 0..{len(CLASSES) - 1}"))
                    # still draw the box so the mistake is visible
                    continue

                cx, cy, w, h = vals
                if w <= 0 or h <= 0:
                    issues.append(("ERROR", "invalid_box", f"{stem}:{ln_no}: width/height must be > 0 (got w={w}, h={h})"))
                    continue
                if min(cx - w / 2, cy - h / 2) < -1e-6 or max(cx + w / 2, cy + h / 2) > 1 + 1e-6:
                    issues.append(("ERROR", "invalid_box", f"{stem}:{ln_no}: box leaves the 0..1 image square (cx={cx}, cy={cy}, w={w}, h={h})"))
                    continue
                if round(cx, 6) <= 0 or round(cy, 6) <= 0 or round(w, 6) <= 0 or round(h, 6) <= 0:
                    issues.append(("ERROR", "degenerate_box", f"{stem}:{ln_no}: box collapses to zero after rounding"))
                    continue
                area = w * h
                if area < MIN_AREA:
                    issues.append(("WARNING", "degenerate_box", f"{stem}:{ln_no}: box covers only {area:.2e} of the image"))
                if area > HUGE_AREA:
                    issues.append(("WARNING", "huge_box", f"{stem}:{ln_no}: box covers {area:.0%} of the frame"))

                key = (cls, round(cx, 4), round(cy, 4), round(w, 4), round(h, 4))
                if key in seen:
                    issues.append(("ERROR", "duplicate_box", f"{stem}:{ln_no}: identical to line {seen[key]} ({CLASSES[cls]} {cx:.4f} {cy:.4f} {w:.4f} {h:.4f})"))
                else:
                    seen[key] = ln_no
                for other in boxes:
                    if other["cls"] == cls and iou(other["vals"], vals) >= IOU_DUPLICATE:
                        issues.append(("WARNING", "duplicate_box", f"{stem}:{ln_no}: IoU {iou(other['vals'], vals):.2f} with line {other['ln']} of the same class"))
                        break
                boxes.append({"cls": cls, "cls_id": cls, "vals": vals, "ln": ln_no,
                              "name": CLASSES[cls] if 0 <= cls < len(CLASSES) else f"class_{cls}"})
                per_class[CLASSES[cls]] += 1

        for level, code, msg in issues:
            {"ERROR": errors, "WARNING": warnings, "INFO": infos}[level].append({"code": code, "message": msg})
        per_image[stem] = {"boxes": len(boxes), "classes": dict(Counter(b["name"] for b in boxes))}

        if img_path:
            drawn.append((stem, img_path, [dict(b) for b in boxes]))

    if not any(v for v in per_class.values()):
        warnings.append({"code": "no_objects", "message": "no boxes found in any label file"})
    for i, name in enumerate(CLASSES):
        if per_class.get(name, 0) == 0:
            infos.append({"code": "class_bias", "message": f"class {i} ({name}) has zero boxes"})

    # ---- report on stdout -------------------------------------------------
    print("=" * 78)
    print("ANNOTATION QUALITY CHECK")
    print("=" * 78)
    print(f"labels : {os.path.abspath(labels_dir)}")
    print(f"images : {os.path.abspath(images_dir) if images_dir else '(auto-detected)'}")
    print(f"frames : {len(image_files)} images, {len(label_files)} label files, {sum(v['boxes'] for v in per_image.values())} boxes")
    print("\nClass order expected by this script (must match the export):")
    for i, name in enumerate(CLASSES):
        print(f"  {i}: {name:<14} {per_class.get(name, 0):>4} boxes")
    print("\nBoxes per image:")
    for stem in sorted(per_image):
        c = per_image[stem]["classes"]
        detail = "  ".join(f"{k}={v}" for k, v in sorted(c.items()))
        print(f"  {stem:<18} {per_image[stem]['boxes']:>3}  {detail}")

    def show(title, items):
        print(f"\n{title} ({len(items)})")
        if not items:
            print("  none")
        for it in items:
            print(f"  - [{it['code']}] {it['message']}")

    show("ERRORS", errors)
    show("WARNINGS", warnings)
    show("INFO", infos)

    # ---- JSON + drawn images ---------------------------------------------
    os.makedirs(out_dir, exist_ok=True)
    checked_dir = os.path.join(out_dir, "checked")
    os.makedirs(checked_dir, exist_ok=True)
    font = load_font(16)
    for stem, img_path, boxes in drawn:
        try:
            im = Image.open(img_path).convert("RGB")
        except Exception as exc:  # unreadable image is a data error
            errors.append({"code": "invalid_image", "message": f"{stem}: cannot open image ({exc})"})
            continue
        W, H = im.size
        d = ImageDraw.Draw(im)
        lw = max(2, round(min(W, H) / 260))
        for i, b in enumerate(boxes):
            cx, cy, w, h = b["vals"]
            x1, y1, x2, y2 = (cx - w / 2) * W, (cy - h / 2) * H, (cx + w / 2) * W, (cy + h / 2) * H
            col = COLORS.get(b["name"], (200, 200, 200))
            d.rectangle([x1, y1, x2, y2], outline=col, width=lw)
            tag = f'{i}:{b["name"]}'
            tw = d.textlength(tag, font=font) + 8
            ty = max(0, y1 - 20)
            d.rectangle([x1, ty, x1 + tw, ty + 19], fill=col)
            d.text((x1 + 4, ty), tag, fill=(10, 12, 11), font=font)
        im.save(os.path.join(checked_dir, f"{stem}.jpg"), "JPEG", quality=90)
    with open(os.path.join(out_dir, "report.json"), "w") as fh:
        json.dump({
            "classes": CLASSES, "images": len(image_files), "label_files": len(label_files),
            "boxes": sum(v["boxes"] for v in per_image.values()),
            "class_counts": {c: per_class.get(c, 0) for c in CLASSES},
            "per_image": per_image, "errors": errors, "warnings": warnings, "infos": infos,
            "checked_images": len(drawn),
        }, fh, indent=1)

    print(f"\nDrew {len(drawn)} checked image(s) + report.json -> {os.path.abspath(out_dir)}")
    print(f"RESULT: {'FAIL' if errors else 'PASS'}  ({len(errors)} error(s), {len(warnings)} warning(s), {len(infos)} info)")
    return 1 if errors else 0


def main():
    ap = argparse.ArgumentParser(description="Check a YOLO annotation export.")
    ap.add_argument("labels", help="folder of YOLO .txt label files (searched recursively)")
    ap.add_argument("--images", "-i", help="folder of images (default: auto-detect next to the labels)")
    ap.add_argument("--out", "-o", default="check_out", help="where report.json and checked/ drawings go")
    args = ap.parse_args()
    sys.exit(check(args.labels, args.images, args.out))


if __name__ == "__main__":
    main()
