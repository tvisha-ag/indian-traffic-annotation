import { useEffect } from "react";
import {
  CLASS_COLOR,
  CLASS_INK,
  CLASS_ORDER,
  checkedSrc,
  dataset,
  pad2,
} from "../lib/data";

/** Adds .is-in to .reveal blocks the first time they scroll into view. */
export function useReveal() {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(".reveal:not(.is-in)"));
    if (!("IntersectionObserver" in window)) {
      nodes.forEach((n) => n.classList.add("is-in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, []);
}

const T = dataset.totals;
const C = dataset.checker;
const R = dataset.review;

/* ------------------------------------------------------------------ */
/* 02 — Method                                                         */
/* ------------------------------------------------------------------ */

const STEPS = [
  {
    n: "01",
    title: "Collect",
    body: "Thirty openly licensed road photos from India, downloaded at 1800 px. Not self-shot — the full credit list is further down.",
    artifact: "raw/ → photos/",
  },
  {
    n: "02",
    title: "Pre-label",
    body: "A COCO detector (YOLOv10s, ONNX, 0.22 confidence) proposes boxes. Face and number-plate detectors run at the same time and keep their own regions.",
    artifact: "tools/prelabel.py → work/detections_raw.json",
  },
  {
    n: "03",
    title: "Review on grid crops",
    body: "Each frame is cropped to its region of interest and re-drawn with numbered candidates. Auto-rickshaws get re-labelled from truck/bus/car, duplicates and non-objects are dropped, signs are placed by hand.",
    artifact: "work/review.json",
  },
  {
    n: "04",
    title: "Blur, then export",
    body: "Faces and plates are Gaussian-blurred (detector hits plus manual boxes). Boxes are mapped into the cropped frame and written as YOLO lines.",
    artifact: "tools/anonymize.py · tools/build_labels.py → labels/",
  },
  {
    n: "05",
    title: "Check",
    body: "The checker re-reads the export: schema, geometry, duplicates, class IDs, counts — then draws every box onto every frame for inspection.",
    artifact: "check_out/report.json · check_out/checked/",
  },
];

export function Method() {
  return (
    <section
      id="method"
      className="scroll-mt-24 border-t border-rule bg-paper-soft/60 px-5 py-20 sm:px-8 lg:px-12 lg:py-28"
    >
      <div className="mx-auto max-w-[1240px]">
        <div className="reveal grid gap-6 lg:grid-cols-12 lg:items-end grid-cols-1">
          <div className="lg:col-span-7">
            <p className="eyebrow text-vermilion">02 — Method</p>
            <h2 className="display mt-4 text-[38px] sm:text-[52px] lg:text-[62px]">
              From a photograph
              <br />
              to five numbers.
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="max-w-[46ch] text-[15px] leading-relaxed text-ink-soft">
              Nothing is labelled straight out of a model. Every box that ships was either kept,
              re-labelled or drawn during a visual review, and every step leaves a file behind so the
              decision can be audited.
            </p>
          </div>
        </div>

        <ol className="reveal mt-12 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-5 grid-cols-1">
          {STEPS.map((s) => (
            <li key={s.n} className="border-t border-ink/25 pt-4">
              <div className="flex items-baseline justify-between">
                <span className="display text-[36px] leading-none text-ink tabular">{s.n}</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-mute">
                  step
                </span>
              </div>
              <h3 className="mt-4 font-sans text-[17px] font-semibold tracking-tight text-ink">
                {s.title}
              </h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">{s.body}</p>
              <p className="mt-4 break-words font-mono text-[10.5px] leading-relaxed text-ink-mute">
                {s.artifact}
              </p>
            </li>
          ))}
        </ol>

        <div className="reveal mt-14 border-l-2 border-marigold bg-paper px-6 py-7 sm:px-8">
          <p className="eyebrow text-ink-mute">AI help, stated plainly</p>
          <h3 className="display mt-3 text-[30px] sm:text-[36px]">
            Built with AI help — and labelled with it too.
          </h3>
          <div className="mt-5 grid gap-x-8 gap-y-4 text-[13.5px] leading-relaxed text-ink-soft md:grid-cols-3 grid-cols-1">
            <p>
              <span className="font-semibold text-ink">Pre-labels.</span> The detector proposed{" "}
              {R.candidates} candidate boxes. The review kept {R.kept}, re-labelled {R.relabelled} and
              rejected {R.dropped}. {R.added} boxes were drawn by hand — every traffic sign and a
              handful of missed vehicles.
            </p>
            <p>
              <span className="font-semibold text-ink">Review.</span> The re-labelling and review were
              done by the same AI assistant that wrote this page, on numbered grid crops. That makes
              this a strong first pass, not a human-certified ground truth. Spot-check before you
              train on it.
            </p>
            <p>
              <span className="font-semibold text-ink">Code.</span>{" "}
              <span className="font-mono text-[12px]">check_annotations.py</span> was written with AI
              help. The README walks through each check in plain language, and the script was also
              run against deliberately broken annotations to prove the checks fire.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 03 — Checker                                                        */
/* ------------------------------------------------------------------ */

const CHECKS: { code: string; title: string; body: string; level: "ERROR" | "WARNING" | "INFO" | "BOTH" }[] = [
  {
    code: "missing_label_file",
    title: "Every image has a label file",
    body: "An image without a sibling .txt would silently train as pure background. Error.",
    level: "ERROR",
  },
  {
    code: "unknown_class",
    title: "Class IDs sit inside 0…6",
    body: "The first token must be one of the seven IDs. Catches a wrong class order or a stale export. Error.",
    level: "ERROR",
  },
  {
    code: "invalid_box",
    title: "Boxes are well-formed",
    body: "Five fields, numeric, width and height > 0, and the whole box inside the 0–1 square. Error.",
    level: "ERROR",
  },
  {
    code: "duplicate_box",
    title: "No box is counted twice",
    body: "Identical geometry in the same class is an error. Same-class IoU ≥ 0.95 is a warning.",
    level: "BOTH",
  },
  {
    code: "degenerate / huge",
    title: "No unusable or runaway boxes",
    body: "A box under 1e-5 of the frame is not a usable target; one covering over 90% is usually a slip.",
    level: "WARNING",
  },
  {
    code: "empty / orphan files",
    title: "Nothing is silently empty",
    body: "An empty .txt, or a .txt without an image, is reported as information rather than hidden.",
    level: "INFO",
  },
  {
    code: "class counts",
    title: "Objects per class and per image",
    body: "The class order the script expects is printed first, so it can be compared with the export. A class with zero boxes is called out.",
    level: "INFO",
  },
  {
    code: "draws the boxes",
    title: "Then it draws every box",
    body: "check_out/checked/<frame>.jpg is rendered from the .txt files, not from the model — the quickest way to see a misplaced box.",
    level: "INFO",
  },
];

const LEVEL_STYLE: Record<string, string> = {
  ERROR: "text-[#ff8a70]",
  WARNING: "text-[#f0c869]",
  INFO: "text-[#8fb3a6]",
  BOTH: "text-[#ff8a70]",
};

const INJECTED = [
  { code: "unknown_class", detail: "class id 9", level: "error" },
  { code: "invalid_box ×3", detail: "4 fields · negative width · box outside 0–1", level: "error" },
  { code: "degenerate_box", detail: "collapses to zero", level: "error" },
  { code: "missing_label_file", detail: "image with no .txt", level: "error" },
  { code: "huge_box", detail: "covers 96% of the frame", level: "warn" },
  { code: "empty_label_file", detail: "0 boxes", level: "info" },
  { code: "orphan_label_file", detail: ".txt with no image", level: "info" },
];

export function Checker() {
  const rows = CLASS_ORDER.map((name, i) => ({
    i,
    name,
    count: C.classCounts?.[name] ?? 0,
  }));
  const drawKeys = ["india_road_01", "india_road_12", "india_road_28"].filter((k) => checkedSrc(k));

  return (
    <section id="checker" className="scroll-mt-24 bg-night px-5 py-20 text-paper-soft sm:px-8 lg:px-12 lg:py-28">
      <div className="mx-auto max-w-[1240px]">
        <div className="reveal grid gap-6 lg:grid-cols-12 lg:items-end grid-cols-1">
          <div className="lg:col-span-7">
            <p className="eyebrow text-marigold">03 — The audit</p>
            <h2 className="display mt-4 text-[38px] text-paper-soft sm:text-[52px] lg:text-[62px]">
              A checker that
              <br />
              would notice.
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="max-w-[46ch] text-[15px] leading-relaxed text-paper-soft/70">
              <span className="font-mono text-[13px] text-paper-soft">check_annotations.py</span> reads
              the export the way a trainer would: parse, validate, count — then draw. It exits non-zero
              if anything is wrong, so it can sit in front of a training run.
            </p>
          </div>
        </div>

        <div className="mt-12 grid gap-10 lg:grid-cols-12 lg:gap-8 grid-cols-1">
          <div className="reveal min-w-0 lg:col-span-7">
            <div className="term scroll-thin overflow-x-auto rounded-[2px] border border-night-line p-5 sm:p-6">
              <div className="whitespace-pre">
                <span className="term-dim">$</span> python check_annotations.py dataset/data/labels --images
                dataset/data/images
              </div>
              <div className="mt-4 whitespace-pre">ANNOTATION QUALITY CHECK</div>
              <div className="term-dim whitespace-pre">labels : dataset/data/labels</div>
              <div className="term-dim whitespace-pre">images : dataset/data/images</div>
              <div className="whitespace-pre">
                frames : {C.images} images, {C.labelFiles} label files, {C.boxes} boxes
              </div>
              <div className="mt-4 whitespace-pre">Class order expected by this script (must match the export):</div>
              {rows.map((r) => (
                <div key={r.name} className="whitespace-pre">
                  <span className="term-dim">{"  "}{r.i}: </span>
                  <span style={{ color: CLASS_COLOR[r.name] }}>{r.name.padEnd(14, " ")}</span>
                  <span className="term-dim">{String(r.count).padStart(4, " ")} boxes</span>
                </div>
              ))}
              <div className="term-rule mt-4 whitespace-pre pt-3">
                <span className="term-green">ERRORS (0)</span>
                <span className="term-dim">  none</span>
              </div>
              <div className="whitespace-pre">
                <span className="term-green">WARNINGS (0)</span>
                <span className="term-dim">  none</span>
              </div>
              <div className="whitespace-pre">
                <span className="term-green">RESULT: PASS</span>
                <span className="term-dim">  (0 error(s), 0 warning(s), 0 info)</span>
              </div>
              <div className="term-dim whitespace-pre">
                Drew {C.checkedImages} checked image(s) + report.json -&gt; check_out
              </div>
            </div>

            <p className="mt-4 max-w-[60ch] text-[13px] leading-relaxed text-paper-soft/60">
              One command, run from the repository root. The same script is what produced the three
              drawings below: boxes rendered straight from the exported coordinates.
            </p>

            <div className="mt-6 grid grid-cols-3 gap-3 sm:gap-4">
              {drawKeys.map((k) => {
                const f = dataset.frames.find((fr) => fr.key === k)!;
                return (
                  <figure key={k} className="border border-night-line bg-night-soft">
                    <img
                      src={checkedSrc(k)}
                      alt={`Checker drawing of ${k}: ${f.objects} boxes drawn from its label file`}
                      className="block h-auto w-full"
                      loading="lazy"
                    />
                    <figcaption className="flex items-baseline justify-between gap-2 px-2.5 py-2 font-mono text-[9.5px] uppercase tracking-[0.06em] text-paper-soft/55">
                      <span>{k.replace("india_road_", "frame ")}</span>
                      <span className="whitespace-nowrap">{f.objects} boxes</span>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
            <p className="mt-3 font-mono text-[10.5px] leading-relaxed text-paper-soft/45">
              check_out/checked/ — drawn by check_annotations.py from the .txt files
            </p>
          </div>

          <div className="reveal min-w-0 lg:col-span-5">
            <div className="border border-night-line bg-night-soft/60">
              <p className="eyebrow border-b border-night-line px-5 py-3.5 text-paper-soft/55">
                What it looks for
              </p>
              <ul>
                {CHECKS.map((c) => (
                  <li key={c.code} className="border-b border-night-line/70 px-5 py-4 last:border-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-[14.5px] font-medium text-paper-soft">{c.title}</h3>
                      <span
                        className={`shrink-0 font-mono text-[9px] uppercase tracking-[0.1em] ${LEVEL_STYLE[c.level]}`}
                      >
                        {c.level === "BOTH" ? "ERROR + WARN" : c.level}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-paper-soft/65">{c.body}</p>
                    <p className="mt-2 font-mono text-[10.5px] text-paper-soft/40">{c.code}</p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 border border-night-line p-5">
              <p className="eyebrow text-paper-soft/55">Tested against bad data</p>
              <p className="mt-3 text-[13px] leading-relaxed text-paper-soft/70">
                A passing checker proves nothing until it fails on purpose. Two throwaway fixtures were
                run through it:
              </p>
              <div className="mt-4 font-mono text-[11.5px] leading-relaxed">
                <div className="text-paper-soft/85">
                  bad export <span className="term-dim">→</span>{" "}
                  <span className="text-[#ff8a70]">6 errors</span>{" "}
                  <span className="term-dim">·</span> <span className="text-[#f0c869]">1 warning</span>{" "}
                  <span className="term-dim">· 3 info</span>
                </div>
                <div className="text-paper-soft/85">
                  duplicate probe <span className="term-dim">→</span>{" "}
                  <span className="text-[#ff8a70]">2 errors</span>{" "}
                  <span className="term-dim">·</span> <span className="text-[#f0c869]">2 warnings</span>
                </div>
              </div>
              <ul className="mt-4 flex flex-wrap gap-x-2 gap-y-2">
                {INJECTED.map((it) => (
                  <li
                    key={it.code}
                    title={it.detail}
                    className={`rounded-[2px] border px-2 py-1 font-mono text-[10.5px] ${
                      it.level === "error"
                        ? "border-[#ff8a70]/40 text-[#ff8a70]"
                        : it.level === "warn"
                          ? "border-[#f0c869]/40 text-[#f0c869]"
                          : "border-paper-soft/20 text-paper-soft/55"
                    }`}
                  >
                    {it.code}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[12px] leading-relaxed text-paper-soft/50">
                Hover a chip for the injected fault. The duplicate probe used one exact double and one
                near-identical box; both were reported. The fixtures live in /tmp and are not part of the
                repo.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 04 — Guidelines                                                     */
/* ------------------------------------------------------------------ */

const RULES = [
  {
    id: "R1",
    title: "Hidden vehicles",
    tag: "> 60% hidden → no box",
    body: "If more than about 60% of a vehicle is behind another object, leave it unlabelled. Box only the bodywork you can actually see — never the guessed full extent. A peek of roof or bumper is not an object.",
  },
  {
    id: "R2",
    title: "Cut-off objects",
    tag: "≥ 40% inside → box to the edge",
    body: "Label an object that is cut by the frame when at least ~40% of it is visible and it can still be named. The box runs to the image edge and stops there; nothing is extended past the frame.",
  },
  {
    id: "R3",
    title: "Tiny or distant objects",
    tag: "< 2% of the short side → skip",
    body: "Skip anything whose shorter side would be under about 2% of the frame's shorter side — roughly 8 px after a resize to 640 px — or that you cannot name with confidence. No maybe-boxes: emptiness is information too.",
  },
  {
    id: "R4",
    title: "Riders on two-wheelers",
    tag: "one box = vehicle + rider(s)",
    body: "Draw one box around the two-wheeler and everyone on it, pillion included. Riders and drivers are never separate pedestrians. Someone walking a bike beside them at walking pace is two_wheeler plus pedestrian. The same logic makes the driver part of an auto-rickshaw's box.",
  },
];

const CLASS_ROWS: Record<string, { include: string; exclude: string }> = {
  car: {
    include: "Hatchbacks, sedans, SUVs, taxis, police jeeps, vans, cars parked at the kerb.",
    exclude: "Auto-rickshaws, buses, trucks. A bus-bodied van is a bus.",
  },
  two_wheeler: {
    include: "Motorcycles, scooters, mopeds and electric two-wheelers — with a rider, a pillion or parked.",
    exclude: "Bicycles, cycle-rickshaws, and anything with three wheels.",
  },
  auto_rickshaw: {
    include: "Three-wheeled auto-rickshaws: yellow-green, CNG, e-rickshaws and shared autos, moving or parked.",
    exclude: "Bicycle rickshaws, three-wheeled goods carriers (truck).",
  },
  bus: {
    include: "City and private buses, school buses, mini-buses, double-deckers.",
    exclude: "Plain vans and Tempo Travellers unless bus-bodied.",
  },
  truck: {
    include: "Goods vehicles: pickups with cargo beds, light trucks, tippers, container trucks, tractor-trailers.",
    exclude: "Buses, and trailers standing on their own without a tractor.",
  },
  pedestrian: {
    include: "People on foot or standing: walkers, traffic police, vendors, a person pushing a handcart.",
    exclude: "Riders, drivers and passengers; people entirely hidden behind a vehicle.",
  },
  traffic_sign: {
    include: "Physical road signs only: warning triangles, prohibition circles, direction boards, kilometre stones.",
    exclude: "Shop boards, hoardings, painted road text, anything mounted on a vehicle.",
  },
};

export function Guidelines() {
  return (
    <section
      id="guidelines"
      className="scroll-mt-24 border-t border-rule bg-paper px-5 py-20 sm:px-8 lg:px-12 lg:py-28"
    >
      <div className="mx-auto max-w-[1240px]">
        <div className="reveal grid gap-6 lg:grid-cols-12 lg:items-end grid-cols-1">
          <div className="lg:col-span-7">
            <p className="eyebrow text-vermilion">04 — The rules</p>
            <h2 className="display mt-4 text-[38px] sm:text-[52px] lg:text-[62px]">
              Four hard cases,
              <br />
              four decisions.
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="max-w-[46ch] text-[15px] leading-relaxed text-ink-soft">
              A box is only useful if a second person would draw it the same way. These are the
              tie-breakers agreed before a single box was drawn; the full text lives in{" "}
              <span className="font-mono text-[13px]">GUIDELINES.md</span>.
            </p>
          </div>
        </div>

        <div className="reveal mt-11 grid gap-5 sm:grid-cols-2 grid-cols-1">
          {RULES.map((r) => (
            <article key={r.id} className="sheet flex flex-col p-6 sm:p-7">
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-mono text-[11px] tracking-[0.14em] text-vermilion">{r.id}</span>
                <span className="rounded-full border border-ink/15 px-2.5 py-1 font-mono text-[10.5px] text-ink-soft">
                  {r.tag}
                </span>
              </div>
              <h3 className="display mt-4 text-[30px] leading-none">{r.title}</h3>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">{r.body}</p>
            </article>
          ))}
        </div>

        <div className="reveal mt-14">
          <p className="eyebrow text-ink-mute">Class definitions</p>
          <div className="scroll-thin mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="border-y border-ink/25 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-mute">
                  <th className="w-[40px] py-3 font-normal">id</th>
                  <th className="w-[168px] py-3 font-normal">class</th>
                  <th className="py-3 pr-6 font-normal">Include</th>
                  <th className="py-3 font-normal">Not</th>
                </tr>
              </thead>
              <tbody>
                {CLASS_ORDER.map((name, i) => (
                  <tr key={name} className="border-b border-rule-soft align-top">
                    <td className="py-3.5 font-mono text-[12px] text-ink-mute tabular">{i}</td>
                    <td className="py-3.5 pr-4">
                      <span className="inline-flex items-center gap-2">
                        <span className="dot" style={{ background: CLASS_COLOR[name] }} />
                        <span className="font-mono text-[12.5px]" style={{ color: CLASS_INK[name] }}>
                          {name}
                        </span>
                      </span>
                    </td>
                    <td className="py-3.5 pr-6 text-[13.5px] leading-relaxed text-ink-soft">
                      {CLASS_ROWS[name].include}
                    </td>
                    <td className="py-3.5 text-[13.5px] leading-relaxed text-ink-mute">
                      {CLASS_ROWS[name].exclude}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-5 max-w-[74ch] text-[13px] leading-relaxed text-ink-mute">
            Not in the schema at all: animals (cows and dogs are common on Indian roads), bicycles,
            handcarts, buildings and hoardings. General rule for every class: one tight box per visible
            object, no overlap between boxes of the same object, and the class order above is fixed.
          </p>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 05 — Provenance                                                     */
/* ------------------------------------------------------------------ */

const TREE = `indian-traffic-annotation/
├── README.md · GUIDELINES.md · check_annotations.py
├── photos/          30 publishable frames, faces + plates blurred
├── photos_final/    cropped frames the labels were drawn on
├── labels/          30 YOLO .txt files, one per frame
├── dataset/         data/{images,labels} + dataset.yaml
├── check_out/       report.json + checked/ (30 drawings)
├── tools/           pre-label, privacy, label build, site data
├── work/            selection, candidates, redactions, review.json
└── src/             this dashboard`;

export function Provenance() {
  const credits = dataset.frames;
  return (
    <section
      id="provenance"
      className="scroll-mt-24 border-t border-rule bg-paper-soft/60 px-5 py-20 sm:px-8 lg:px-12 lg:py-28"
    >
      <div className="mx-auto max-w-[1240px]">
        <div className="reveal grid gap-6 lg:grid-cols-12 lg:items-end grid-cols-1">
          <div className="lg:col-span-7">
            <p className="eyebrow text-vermilion">05 — Provenance</p>
            <h2 className="display mt-4 text-[38px] sm:text-[52px] lg:text-[62px]">
              Where every frame
              <br />
              comes from.
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="max-w-[46ch] text-[15px] leading-relaxed text-ink-soft">
              No photo here was taken by the author. The set is built from openly licensed stock, and
              the licence, the credit and the redactions travel with each frame.
            </p>
          </div>
        </div>

        <div className="mt-12 grid gap-10 lg:grid-cols-12 lg:gap-8 grid-cols-1">
          <div className="reveal min-w-0 lg:col-span-6">
            <dl className="space-y-7">
              <div className="border-l-2 border-ink/20 pl-5">
                <dt className="eyebrow text-ink-mute">Photos</dt>
                <dd className="mt-2.5 max-w-[56ch] text-[14.5px] leading-relaxed text-ink-soft">
                  {T.images} openly licensed Pexels photographs of Indian roads, downloaded at 1800 px
                  and cropped to the labelled region. They are not self-shot; each credit below links to
                  the original.
                </dd>
              </div>
              <div className="border-l-2 border-ink/20 pl-5">
                <dt className="eyebrow text-ink-mute">Privacy</dt>
                <dd className="mt-2.5 max-w-[56ch] text-[14.5px] leading-relaxed text-ink-soft">
                  {T.facesBlurred} faces and {T.platesBlurred} number plates were blurred before
                  export — detector hits plus manual boxes for small, backlit or occluded faces. No
                  unblurred original is published.
                </dd>
              </div>
              <div className="border-l-2 border-ink/20 pl-5">
                <dt className="eyebrow text-ink-mute">Labels</dt>
                <dd className="mt-2.5 max-w-[56ch] text-[14.5px] leading-relaxed text-ink-soft">
                  A YOLO export with one .txt per exported frame. All {T.images} frames are listed under
                  train; there is no held-out test split, because a split of 30 frames would be noise.
                  Annotation is AI-assisted and not human-certified.
                </dd>
              </div>
              <div className="border-l-2 border-ink/20 pl-5">
                <dt className="eyebrow text-ink-mute">Reuse</dt>
                <dd className="mt-2.5 max-w-[56ch] text-[14.5px] leading-relaxed text-ink-soft">
                  Photos keep their Pexels licence and attribution. The annotations, guidelines and
                  scripts are released for reuse with credit to this repository.
                </dd>
              </div>
            </dl>
          </div>

          <div className="reveal min-w-0 lg:col-span-6">
            <div className="term scroll-thin overflow-x-auto rounded-[2px] p-5 sm:p-6">
              {TREE.split("\n").map((line, i) => (
                <div key={i} className="whitespace-pre">
                  {line}
                </div>
              ))}
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-ink-mute">
              Large working files (<span className="font-mono">raw/</span>,{" "}
              <span className="font-mono">models/</span>) stay out of git; the README says how to fetch
              them and rebuild every artefact from scratch.
            </p>
            <div className="mt-6 grid grid-cols-3 gap-3">
              {[
                { v: pad2(T.images), k: "frames" },
                { v: String(T.objects), k: "boxes" },
                { v: pad2(T.classes), k: "classes" },
              ].map((s) => (
                <div key={s.k} className="border border-ink/12 px-4 py-4" style={{ borderColor: "rgba(20,32,28,0.12)" }}>
                  <div className="display text-[34px] leading-none tabular">{s.v}</div>
                  <div className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-mute">
                    {s.k}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="reveal mt-14">
          <p className="eyebrow text-ink-mute">Photo credits — {T.images} frames</p>
          <ul className="mt-5 grid gap-x-8 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3 grid-cols-1">
            {credits.map((f) => (
              <li key={f.key} className="flex items-baseline gap-3 text-[12.5px]">
                <span className="font-mono text-[11px] text-ink-mute tabular">{pad2(f.index)}</span>
                <span className="min-w-0 truncate text-ink-soft">{f.credit.photographer}</span>
                <a
                  href={f.credit.page}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto shrink-0 font-mono text-[10.5px] text-ink-mute underline decoration-ink/20 underline-offset-2 transition hover:text-vermilion"
                  aria-label={`Pexels photo ${f.credit.pexelsId} by ${f.credit.photographer}`}
                >
                  #{f.credit.pexelsId} ↗
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-night-line bg-night px-5 py-12 text-paper-soft sm:px-8 lg:px-12">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="display text-[34px] leading-none">indian-traffic-annotation</p>
          <p className="mt-3 max-w-[56ch] text-[13px] leading-relaxed text-paper-soft/60">
            Thirty frames, seven classes, one YOLO export — plus the script that checks it and the rules
            it was drawn by. AI-assisted throughout; read the disclosure before training on it.
          </p>
        </div>
        <div className="flex flex-col gap-3 text-[12.5px] text-paper-soft/60 lg:items-end">
          <nav className="flex flex-wrap gap-x-5 gap-y-2 font-mono text-[11px] uppercase tracking-[0.1em]" aria-label="Footer">
            <a className="transition hover:text-paper-soft" href="#frames">Frames</a>
            <a className="transition hover:text-paper-soft" href="#method">Method</a>
            <a className="transition hover:text-paper-soft" href="#checker">Checker</a>
            <a className="transition hover:text-paper-soft" href="#guidelines">Guidelines</a>
            <a className="transition hover:text-paper-soft" href="#provenance">Provenance</a>
          </nav>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-paper-soft/40">
            release {dataset.release} · {pad2(T.images)} frames · {T.objects} boxes ·{" "}
            {pad2(T.errors)} checker errors
          </p>
        </div>
      </div>
    </footer>
  );
}
