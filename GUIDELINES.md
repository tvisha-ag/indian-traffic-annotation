# Annotation guidelines — Indian Road Annotation Set v1.0

These are the rules the 170 boxes in this release were drawn by. They exist so that a
second annotator, given the same photograph, would draw the same box. When a situation
is not covered here, prefer the more conservative action (fewer boxes, tighter boxes) and
write the case down so the next release can decide it.

- **Frames:** 30 still photographs of Indian roads (city streets, highways, sign-specific shots).
- **Export:** YOLO `.txt` per frame, one class per line: `class cx cy w h`, all normalised
  to the exported frame (values in `0..1`).
- **Fixed class order:** `0 car, 1 two_wheeler, 2 auto_rickshaw, 3 bus, 4 truck, 5 pedestrian, 6 traffic_sign`.
  The same order is in `dataset/dataset.yaml`, `check_annotations.py` and this document. Do not re-order.

---

## 1. Classes

| id | class | include | do not include |
|---:|-------|---------|----------------|
| 0 | `car` | Hatchbacks, sedans, SUVs, taxis, police jeeps, vans, parked cars at the kerb. | Auto-rickshaws, buses, trucks. A bus-bodied van is a `bus`. |
| 1 | `two_wheeler` | Motorcycles, scooters, mopeds and electric two-wheelers — with a rider, a pillion or parked. | Bicycles, cycle-rickshaws, anything with three wheels. |
| 2 | `auto_rickshaw` | Three-wheeled auto-rickshaws: yellow-green, CNG, e-rickshaws and shared autos, moving or parked. | Bicycle rickshaws. Three-wheeled goods carriers are `truck`. |
| 3 | `bus` | City and private buses, school buses, mini-buses, double-deckers. | Plain vans and Tempo Travellers unless bus-bodied. |
| 4 | `truck` | Goods vehicles: pickups with cargo beds, light trucks, tippers, container trucks, tractor-trailers, three-wheeled cargo autos. | Buses. A trailer standing alone without a tractor. |
| 5 | `pedestrian` | People on foot or standing: walkers, traffic police, vendors, a person pushing a handcart or walking a bicycle. | Riders, drivers, passengers; people entirely hidden behind a vehicle. |
| 6 | `traffic_sign` | Physical road signs only: warning triangles, prohibition circles, direction boards, sign clusters, kilometre stones. | Shop boards, hoardings, banners, painted road text, traffic-light heads (out of scope in v1.0). |

**Not labelled at all:** animals (cows and dogs are common on Indian roads), bicycles,
handcarts, buildings, poles, trees, sky. If it is not one of the seven classes above, it
gets no box.

---

## 2. Drawing rules

1. **One box per physical object.** Two vehicles get two boxes; a vehicle and its shadow get one.
2. **Tight to the visible pixels** of the object's own outline (tyres, mirrors, body). No padding,
   no box around "context".
3. **Only the visible part is boxed.** Never enlarge a box to where you think the hidden part
   would be. An axis-aligned rectangle is allowed to include another object crossing in front;
   that is not a reason to skip or split the box.
4. **Boxes stop at the image edge.** No exported box may leave the frame (`x1 ≥ 0`, `x2 ≤ 1`, …).
5. **One label per object.** Never give the same object two classes (e.g. both `truck` and
   `auto_rickshaw`). The class is decided in §1 and confirmed during review.
6. **Reflections, prints, screens and posters are not objects.** A car reflected in a shop window
   is not a `car`; a car on a hoarding is not a `car`.
7. **Line order is not meaningful to YOLO.** This export writes lines sorted by class id and then
   by position, to keep diffs readable.

---

## 3. Hard cases

### 3.1 Hidden / occluded vehicles

- **More than ~60% hidden → no box.** If a vehicle is mostly behind another object, leave it out.
  An ambiguous partial object teaches the model a wrong idea of what the class looks like.
- **40–60% visible → one box around the visible bodywork only.** The box still covers the rectangle
  that contains the visible pixels; it does not reach towards the hidden parts.
- A peeking roof, mirror, bumper or wheel alone is **not** an object.
- A vehicle behind railings or a fence is treated as occluded by that structure: label it only if
  enough of the body is visible to identify the class with confidence.
- Riders and drivers hidden by windscreens or roofs are part of their vehicle's box (§3.4) and are
  not separate pedestrians.

### 3.2 Cut-off objects (cut by the frame edge)

- **At least ~40% of the object inside the frame and still recognisable → label it.** Let the box
  run to the image edge and stop exactly there.
- **Less than ~40%, or the class cannot be named with confidence → skip it.** A sliver of bumper
  or a wheel arch is not a label.
- The 40% test refers to the object, not the box: a long bus entering the frame nose-first is
  labelled once its front half is visible, not when only the nose is.
- Do not "complete" a cut-off box outside the frame; export only the visible rectangle.

### 3.3 Tiny / distant objects

- **Skip anything whose shorter side would be under ~2% of the frame's shorter side.** At the
  usual training resolution (640 px on the short side) that is about 8 px — too small to be a
  fair target.
- **Skip anything you cannot name with confidence.** A two-pixel blob on the horizon is not a
  `two_wheeler`. There are no "maybe" boxes: an empty region is information too, and the checker
  counts objects per class so the class balance is visible.
- Small-but-recognisable objects (a distant motorcycle that clearly reads as a motorcycle, a small
  sign face) are labelled if they pass the 2% test. The export frames were cropped to their region
  of interest precisely to bring such objects above that threshold.

### 3.4 Riders on two-wheelers

- **One box around the two-wheeler and everyone on it** — the rider, and any pillion passenger.
  The box includes helmets, heads, arms and legs.
- **Riders, drivers and passengers are never separate `pedestrian` boxes.** A motorcycle with a
  rider is one object of class `two_wheeler`.
- **A person walking a motorcycle or bicycle beside them at walking pace** is `two_wheeler` +
  `pedestrian` (the two-wheeler still gets its own box, because it carries the vehicle).
- **A person sitting on a parked two-wheeler** is part of that `two_wheeler` box.
- The same logic applies to other vehicles: an auto-rickshaw or car and its driver are one box.
  A cyclist is not labelled at all (bicycles are out of scope) — only a person walking beside a
  bicycle is a `pedestrian`.

### 3.5 Groups of pedestrians

- One box per person. When people overlap, label the people for whom head **and** torso are both
  visible, and skip the ones mostly hidden behind others (apply the same ~60% rule as §3.1).
- A person pushing a handcart or a vendor standing at a stall is a `pedestrian`.
- A person sitting inside a vehicle or on a two-wheeler is not a `pedestrian`.

### 3.6 Parked and stationary vehicles

- Parked cars, auto-rickshaws, buses and trucks are labelled exactly like moving ones, on the same
  visibility tests. Standing traffic on a highway is still `truck`s and `car`s.

### 3.7 Traffic signs

- One box per sign face, including its own border or plate; the mounting pole is excluded unless
  the sign is painted on the pole itself.
- A composite board with several panels under one frame is one `traffic_sign`. Separate boards
  standing side by side are one box each.
- A sign cluster at a junction is therefore several boxes; stacks of chevrons on one plate are one.
- **Not** `traffic_sign`: shop boards, hotel signboards, hoardings, advertising banners, number
  plates, painted road lettering, flags, and traffic-light heads (out of scope in v1.0).

### 3.8 Motion blur, rain and bad light

- If the class and extent are still readable, draw a tight box (motion-blurred auto-rickshaws and
  scooters are labelled in this set).
- If the object is too blurred to name, skip it. Do not guess.

---

## 4. Privacy (before any frame is exported)

- Every **visible face** and every **number plate** is blurred before a frame enters `photos/`,
  `photos_final/`, `labels/` or `dataset/`. Unblurred originals are never published.
- Faces covered completely by a helmet, scarf or a turned-away head with no identifiable features
  are not blurred; when in doubt, blur.
- Blurring is a Gaussian blur with a feathered mask, not a black box, so the scene stays natural.
  Regions are expanded (faces by ~35%, plates by ~70% vertically) so that edges do not survive.
- Regions come from two ONNX detectors at several tile scales plus **26 manual face boxes**
  (`work/manual_redactions.json`) for small, backlit or window-occluded faces the detector missed.
  Totals: **110 faces and 43 number plates blurred**.
- Blurring is *not* applied to labels: a box may cover a blurred face, but no attribute about a
  person's appearance is recorded anywhere in this repository.

---

## 5. Review protocol

1. Each source photo is cropped to its labelled region of interest (`CROPS` in
   `tools/build_labels.py`). **The crop is the annotation frame**: exported coordinates are
   relative to it, and the reviewer only judged objects inside it.
2. An ONNX COCO detector (YOLOv10s, confidence 0.22) proposes candidate boxes. Each is numbered
   on a grid crop (`tools/overlay_prelabels.py`, `tools/gridcrop.py`).
3. The reviewer keeps, re-labels or drops each candidate, and adds boxes by hand, recording the
   decision per frame in `work/review.json`. The dominant correction is
   **COCO has no auto-rickshaw class**: three-wheelers arrive as `truck`, `bus` or `car` and are
   re-labelled to `auto_rickshaw` (26 re-labels). False candidates on signage, bicycles,
   handcarts and painted vehicles are dropped (76 in total). Every `traffic_sign` and a handful of
   missed vehicles/signs were drawn by hand (16 boxes).
4. `tools/build_labels.py` maps the surviving boxes into the crop frame and writes the YOLO files.
5. Result for this release: 230 candidates → 154 kept (26 of them re-labelled) → 170 boxes after
   16 manual additions.

---

## 6. Export format

```
dataset/
├── dataset.yaml          # path: ./data, train: images, val: images, nc: 7, names
├── data.yaml             # identical alias
└── data/
    ├── images/*.jpg      # 30 exported frames, crops of the publishable photos (1200 px wide, ≤1280)
    └── labels/*.txt      # 30 YOLO files, one per image
```

- One line per object: `class cx cy w h` with `cx cy w h` normalised to the exported frame.
- All 30 frames are listed under `train`. There is no held-out validation/test split: with 30
  frames a split would be noise. `val: images` is set only so tools can run out of the box;
  metrics from it are training-set metrics.
- A frame is exported only if it has at least one box; no export frame has an empty label file.
- Images and labels are matched by file name (same stem).

---

## 7. Quality gate

```bash
pip install pillow
python check_annotations.py dataset/data/labels --images dataset/data/images --out check_out
```

The export passes when the script reports **0 errors** and draws all frames into
`check_out/checked/`. Errors block a release: a missing label file, an unknown class id, an
invalid box, a degenerate box or a duplicate box. Warnings (near-duplicate boxes, boxes covering
more than 90% of a frame) are reviewed by eye and either fixed or accepted with a note. This
release: **30 frames, 30 label files, 170 boxes, 0 errors, 0 warnings, 0 info**. The checker was
also run on deliberately broken fixtures to confirm each check fires (see README).

---

## 8. Known gaps in v1.0

- Annotation is **AI-assisted and AI-reviewed**; it is a strong first pass, not human-certified
  ground truth. Spot-check before training and before publishing any result.
- Daytime-heavy, dry weather only: one hazy dusk frame, no night, rain or snow frames.
- City streets dominate; highways are mostly trucks/bus shots, and the sign-specific frames are
  few (8 frames, 12 signs).
- One frame (16) is deliberately a wide street strip; its objects are small, and riders/pedestrians
  were accepted at the low end of the size rule.
- Out of scope in v1.0, and therefore absent from the labels: traffic-light heads, animals,
  bicycles, handcarts, licence-plate text, traffic density, and direction of travel.
- Changes to these rules must bump the release number and be re-run through the checker.
