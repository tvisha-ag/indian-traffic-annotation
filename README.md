# Indian Traffic Annotation

A 30-frame slice of Indian road scenes, labelled for object detection in YOLO format,
privacy-blurred before publication, and audited by a checker that fails loudly.

**Release v1.0** · 30 frames · 170 boxes · 7 classes · checker: **PASS (0 errors, 0 warnings)**

**Live dashboard:** https://tvisha-ag.github.io/indian-traffic-annotation/ 

---

## Class counts

| id | class | boxes | frames containing it |
|---:|---|---:|---:|
| 0 | car | 35 | 14 |
| 1 | two_wheeler | 21 | 9 |
| 2 | auto_rickshaw | 25 | 9 |
| 3 | bus | 13 | 11 |
| 4 | truck | 11 | 8 |
| 5 | pedestrian | 53 | 18 |
| 6 | traffic_sign | 12 | 8 |
| | **total** | **170** | **30 frames** |

Class order is fixed and identical in `dataset/dataset.yaml`, `labels/`, `check_out/report.json`
and `check_annotations.py`.

- **Frames:** 30 exported frames, 1200 px on the long side (no frame exceeds 1280), cropped to the
  labelled region of interest.
- **Labels:** one YOLO `.txt` per frame, `class cx cy w h` normalised to 0–1. No frame is empty.
- **Privacy:** 110 faces and 43 number plates blurred before export (ONNX detectors at several tile
  scales + 26 manual face boxes). Only blurred photos are published.
- **Split:** all frames are listed under `train`; there is no held-out val/test split. With 30
  frames a split would be noise. `dataset.yaml` sets `val: images` only so tools run out of the box.

## Checked images

Drawn by `check_annotations.py` from the `.txt` files — not from the model. All 30 drawings are in
[`check_out/checked/`](check_out/checked).

| | |
|---|---|
| ![Frame 01 — busy street, 26 boxes](check_out/checked/india_road_01.jpg) | ![Frame 12 — four auto-rickshaws and a bus](check_out/checked/india_road_12.jpg) |
| **Frame 01** — 26 boxes: car, two-wheeler, auto-rickshaw, bus, pedestrian | **Frame 12** — 4 × auto-rickshaw + 1 bus |
| ![Frame 10 — three auto-rickshaws seen from behind](check_out/checked/india_road_10.jpg) | ![Frame 28 — roadside sign cluster, five signs](check_out/checked/india_road_28.jpg) |
| **Frame 10** — 3 × auto-rickshaw, 1 bus, 2 cars | **Frame 28** — 5 × traffic sign in one junction cluster |

## Run the checker

```bash
pip install pillow
python check_annotations.py dataset/data/labels --images dataset/data/images --out check_out
```

Result on this export: 30 images, 30 label files, 170 boxes, **0 errors / 0 warnings / 0 info**, and
30 drawings written to `check_out/checked/`. The script exits non-zero if any error is found.

### About `check_annotations.py` — written with AI help

The script was written with AI help, and I have read it until I can explain each check:

- **`missing_label_file` (ERROR)** — an image without a sibling `.txt` would silently train as
  background. The checker lists the stem as an error instead.
- **`unknown_class` (ERROR)** — the first token must be an integer class id `0..6`. Catches a wrong
  class order or a stale export.
- **`invalid_box` (ERROR)** — must be five numeric fields (`class cx cy w h`), width and height
  `> 0`, and the whole box inside the 0–1 image square. Out-of-range boxes get clipped by most
  loaders, which can silently move a box onto the wrong object.
- **`degenerate_box` (ERROR / WARNING)** — a box that collapses to zero after rounding is an error;
  one covering less than `1e-5` of the image is a warning (not a usable target).
- **`duplicate_box` (ERROR / WARNING)** — identical geometry in the same class is an error; a
  same-class IoU ≥ 0.95 is a warning. Duplicates double-count one object.
- **`huge_box` (WARNING)** — a box covering more than 90% of the frame, usually a mis-drawn box
  around the whole image.
- **`empty_label_file` / `orphan_label_file` (INFO)** — an empty `.txt`, or a `.txt` with no image.
- **Class counts (INFO)** — objects per class and per image; a class with zero boxes is called out.
  The expected class order is printed first so it can be compared with the export.
- **Drawings** — `check_out/checked/<frame>.jpg` is rendered from the exported coordinates, so the
  boxes can be inspected visually without opening a training tool.

It was also run on deliberately broken annotations to confirm the checks fire:

- bad-export fixture → **6 errors / 1 warning / 3 info** (unknown class `9`, a 4-field line, negative
  width, a box outside 0–1, a collapsing box, a missing label file; plus huge box, empty and orphan)
- duplicate probe → **2 errors / 2 warnings** (one exact double, one near-identical box)

The fixtures were throwaway files in `/tmp` and are not part of the repo.

## How the labels were made — AI assistance, stated plainly

The photos are openly licensed stock, not self-shot (credits in `work/selection.json` and on the
dashboard). Boxes were produced in a reviewed, AI-assisted pipeline rather than drawn by hand in CVAT:

1. **Pre-label.** `tools/prelabel.py` runs a COCO detector (YOLOv10s, ONNX, confidence 0.22) and
   produces **230 proposals**. COCO has no auto-rickshaw class, so three-wheelers arrive as
   `truck`, `bus` or `car`; **26 boxes were re-labelled**, most of them to `auto_rickshaw`.
2. **Review.** Numbered candidates are checked on grid crops (`tools/gridcrop.py`,
   `tools/overlay_prelabels.py`); decisions are recorded per frame in `work/review.json`.
   **76 false candidates were dropped** (signage mistaken for vehicles, bicycles, handcarts,
   painted or reflected vehicles). **16 boxes were added by hand**: all 12 traffic signs plus four
   missed vehicles/people.
3. **Crop + privacy.** Each photo is cropped to its labelled region of interest (`CROPS` in
   `tools/build_labels.py`); the crop is the annotation frame. Faces and plates are blurred first
   (`tools/anonymize.py`), so no unblurred original enters the published folders.
4. **Export.** `tools/build_labels.py` maps the surviving boxes into the crop frame and writes the
   YOLO files in `labels/` and `dataset/data/labels/`.

**Limitation — read this before training on it.** The review and re-labelling were done with AI
assistance, not by a human annotator drawing every box from scratch. This is a strong, documented
first pass, not human-certified ground truth. Spot-check `check_out/checked/` before publishing
results. `GUIDELINES.md` records the rules the boxes were drawn by and the known gaps.

## Repository layout

```
indian-traffic-annotation/
├── README.md                  this file
├── GUIDELINES.md              labelling rules: hidden, cut-off, tiny objects, riders, privacy
├── LICENSE                    MIT for code and annotations; photos stay Pexels-licensed (credits)
├── requirements.txt           pillow (checker); onnxruntime + numpy for the rebuild pipeline
├── check_annotations.py       annotation quality checker (stdlib + Pillow)
├── dataset/
│   ├── dataset.yaml           YOLO dataset description (path: ./data, train/val: images, nc: 7)
│   ├── data.yaml              identical alias for tools that expect data.yaml
│   └── data/
│       ├── images/*.jpg       30 exported frames (1200 px wide)
│       └── labels/*.txt       30 YOLO label files
├── labels/*.txt               the same 30 label files, flat (one per frame)
├── photos/*.jpg               30 publishable photos (faces + plates blurred), 1600 px max
├── photos_final/*.jpg         cropped exported frames matching the labels
├── check_out/
│   ├── report.json            checker output: counts, per-image detail, issues
│   └── checked/*.jpg          30 drawings with every box drawn and labelled
├── tools/                     prelabel, privacy_detect, anonymize, build_labels, build_site, gridcrop, overlay_prelabels
├── work/                      selection, candidates, redactions, review.json, labels_report.json, preview sheets
├── src/  index.html  package.json   interactive dashboard (React + Vite + Tailwind)
└── docs/
    ├── index.html             built dashboard (single file), served by GitHub Pages
    └── screenshot.jpg         preview of the dashboard used above
```

`raw/` and `models/` (working inputs, ~70 MB: original downloads and ONNX weights) and the QA
preview sheets in `work/preview/` are intentionally **not** committed. `labels/` mirrors
`dataset/data/labels/`; both are kept so the export works with or without the `dataset/` folder.

## Dashboard

![Dashboard: three annotated road frames with their labels](docs/screenshot.jpg)

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # single self-contained file -> dist/index.html
```

The dashboard shows all 30 frames with their drawn boxes, the label file and the review trail for
each frame, the checker output, the labelling rules and the photo credits. All images are inlined,
so `dist/index.html` (about 3.3 MB) works from any static host.

## Rebuild the export from scratch

Requirements: Python 3.10+, `pip install -r requirements.txt`, and Node 20+ for the dashboard.
The working inputs (`raw/` photos, `models/*.onnx`) are not in the repo; fetch them first (see
`work/selection.json` for the Pexels IDs and the three ONNX model sources below).

```bash
python tools/prelabel.py          # COCO proposals        -> work/detections_raw.json
python tools/privacy_detect.py    # face + plate regions  -> work/redactions.json
python tools/anonymize.py         # blur + publish        -> photos/
python tools/build_labels.py      # review + YOLO export  -> labels/, dataset/, photos_final/
python check_annotations.py dataset/data/labels --images dataset/data/images --out check_out
python tools/build_site.py        # dashboard data        -> src/data/dataset.json, src/assets/
npm run build                     #                       -> dist/index.html
```

ONNX models used (none are needed to run the checker or the dashboard):

- `onnx-community/yolov10s` → `onnx/model.onnx` (COCO detector, proposals only)
- `joker5914/yolov8n-license-plate` → `best.onnx` (number-plate redaction)
- UltraFace `version-RFB-320.onnx` from the ONNX model zoo (face redaction)

The pipeline needs `onnxruntime` and `numpy` in addition to `pillow`; the checker itself needs only
Pillow.

## Publish the dashboard (GitHub Pages)

```bash
npm run build
mkdir -p docs && cp dist/index.html docs/index.html
git add docs && git commit -m "Add built dashboard for GitHub Pages" && git push
```

Then on GitHub: **Settings → Pages → Source: Deploy from a branch → Branch `main`, folder `/docs`
→ Save**. The page appears at `https://YOUR-USERNAME.github.io/indian-traffic-annotation/`.
Replace `YOUR-USERNAME` in the link at the top of this file and commit the change.

## Photos, licence and credits

Photos are openly licensed from Pexels and keep their licence and attribution; each frame is
credited in `work/selection.json` and in the dashboard's Provenance section. They are **not**
relicensed by this repository.

Code and annotation files (scripts, dashboard, `labels/`, `dataset/`, `check_out/`, `work/*.json`)
are released under the MIT licence — see [`LICENSE`](LICENSE). Before publishing, replace
`<YOUR NAME>` in that file with your name, and keep the photo credit list intact.

## Known limitations

- AI-assisted annotation with a documented review pass; not human-certified ground truth.
- Daytime-heavy, mostly dry weather; one hazy dusk frame; no night, rain or snow frames.
- 30 frames, no held-out split, small per-class counts.
- One frame (16) is a wide street strip with objects at the low end of the size rule; frames 01,
  16 and 18 are the densest and therefore the noisiest.
- Out of scope in v1.0: traffic-light heads, animals, bicycles, handcarts, number-plate text.
- `photos/` contains the full privacy-blurred photos; the higher-resolution originals at 1800 px
  and the detectors' raw regions live in `work/` and `raw/` and are not published.
