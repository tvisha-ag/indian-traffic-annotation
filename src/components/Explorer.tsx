import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CLASS_COLOR,
  CLASS_INK,
  CLASS_ORDER,
  CLASS_SHORT,
  dataset,
  pad2,
  sortedClassCounts,
  type ClassName,
  type Frame,
} from "../lib/data";
import { FrameImage, FrameTile } from "./FrameView";

export type Filter = ClassName | "all";

interface ExplorerProps {
  filter: Filter;
  onFilter: (f: Filter) => void;
}

const ALL_FRAMES = dataset.frames;

function yoloLines(frame: Frame): string[] {
  return frame.boxes.map((b) => {
    const id = CLASS_ORDER.indexOf(b.c);
    return `${id} ${b.cx.toFixed(6)} ${b.cy.toFixed(6)} ${b.w.toFixed(6)} ${b.h.toFixed(6)}`;
  });
}

export default function Explorer({ filter, onFilter }: ExplorerProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const triggers = useRef<Record<number, HTMLButtonElement | null>>({});

  const shown = useMemo(
    () => (filter === "all" ? ALL_FRAMES : ALL_FRAMES.filter((f) => (f.counts[filter] ?? 0) > 0)),
    [filter],
  );
  const objectCount = shown.reduce((sum, f) => sum + f.objects, 0);

  return (
    <section id="frames" className="scroll-mt-24 border-t border-rule bg-paper px-5 pb-20 pt-16 sm:px-8 lg:px-12 lg:pb-28 lg:pt-24">
      <div className="mx-auto max-w-[1240px]">
        <div className="reveal grid gap-6 lg:grid-cols-12 lg:items-end grid-cols-1">
          <div className="min-w-0 lg:col-span-7">
            <p className="eyebrow text-vermilion">01 — The export</p>
            <h2 className="display mt-4 text-[38px] sm:text-[52px] lg:text-[64px]">
              Thirty frames.
              <br />
              One label file each.
            </h2>
          </div>
          <div className="min-w-0 lg:col-span-5">
            <p className="max-w-[46ch] text-[15px] leading-relaxed text-ink-soft">
              Every photo is cropped to its region of interest, privacy-blurred, and exported at
              the same 0–1 coordinate space as its <span className="font-mono text-[13px]">.txt</span>{" "}
              file. The boxes below are drawn straight from those files — not from the model that
              proposed them.
            </p>
          </div>
        </div>

        <div className="reveal mt-9 flex flex-wrap items-center gap-2">
          <button className="chip" data-active={filter === "all"} onClick={() => onFilter("all")}>
            <span className="dot bg-ink" />
            all frames
            <span className="tabular opacity-60">{ALL_FRAMES.length}</span>
          </button>
          {CLASS_ORDER.map((name) => (
            <button
              key={name}
              className="chip"
              data-active={filter === name}
              onClick={() => onFilter(name)}
              title={`${dataset.frames.filter((f) => (f.counts[name] ?? 0) > 0).length} frames contain ${CLASS_SHORT[name]}`}
            >
              <span className="dot" style={{ background: CLASS_COLOR[name] }} />
              {name}
              <span className="tabular opacity-60">{dataset.classes.find((c) => c.name === name)?.count}</span>
            </button>
          ))}
        </div>

        <div className="reveal mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-rule-soft pb-3 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-mute">
          <span>
            showing {shown.length} of {ALL_FRAMES.length} frames
          </span>
          <span className="text-ink">{objectCount} objects</span>
          <span className="ml-auto normal-case tracking-normal text-[11px]">
            click a frame for its label file, review trail and source
          </span>
        </div>

        <div className="mt-8 grid gap-x-5 gap-y-9 sm:grid-cols-2 xl:grid-cols-3 grid-cols-1">
          {shown.map((f, i) => (
            <figure key={f.key} className="group">
              <button
                ref={(el) => {
                  triggers.current[f.index] = el;
                }}
                onClick={() => setOpenIndex(f.index)}
                className="block w-full rounded-[2px] text-left"
                aria-label={`Open frame ${f.index} of 30: ${f.objects} objects`}
              >
                <FrameTile frame={f} priority={i < 3} />
              </button>
              <figcaption className="mt-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-mono text-[12px] tracking-tight text-ink">
                    frame {pad2(f.index)}
                    <span className="ml-2 text-ink-mute">{f.key.replace("india_road_", "road_")}</span>
                  </span>
                  <span className="whitespace-nowrap text-[12px] text-ink-soft">
                    {f.objects} {f.objects === 1 ? "object" : "objects"}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                  {sortedClassCounts(f).map(({ name, count }) => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1.5 font-mono text-[10.5px]"
                      style={{ color: CLASS_INK[name] }}
                    >
                      <span className="dot" style={{ background: CLASS_COLOR[name] }} />
                      {name} <span className="tabular opacity-70">{count}</span>
                    </span>
                  ))}
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      {openIndex !== null && (
        <FrameModal
          index={openIndex}
          onClose={() => {
            const idx = openIndex;
            setOpenIndex(null);
            requestAnimationFrame(() => triggers.current[idx]?.focus());
          }}
          onStep={(dir) => {
            const at = shown.findIndex((f) => f.index === openIndex);
            if (at === -1) return;
            const next = shown[(at + dir + shown.length) % shown.length];
            setOpenIndex(next.index);
          }}
        />
      )}
    </section>
  );
}

function FrameModal({
  index,
  onClose,
  onStep,
}: {
  index: number;
  onClose: () => void;
  onStep: (dir: -1 | 1) => void;
}) {
  const frame = ALL_FRAMES.find((f) => f.index === index)!;
  const [labels, setLabels] = useState(true);
  const [boxes, setBoxes] = useState(true);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const lines = useMemo(() => yoloLines(frame), [frame]);

  const onKey = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") onStep(1);
      if (e.key === "ArrowLeft") onStep(-1);
    },
    [onClose, onStep],
  );

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      previous?.focus?.();
    };
  }, [onKey]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 lg:p-7"
      role="dialog"
      aria-modal="true"
      aria-label={`Frame ${frame.index}: ${frame.key}`}
    >
      <button
        type="button"
        aria-label="Close frame viewer"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-ink/80 backdrop-blur-[3px]"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative z-10 flex max-h-[95vh] w-full max-w-[1160px] flex-col overflow-hidden rounded-[3px] bg-paper-soft shadow-[0_40px_80px_-30px_rgba(0,0,0,0.8)] outline-none lg:flex-row"
      >
        <div className="relative flex min-h-[240px] flex-1 items-center justify-center overflow-hidden bg-night p-4 sm:p-7">
          <FrameImage frame={frame} showBoxes={boxes} showLabels={labels} maxHeight="64vh" />
          <div className="absolute left-4 top-4 flex items-center gap-2 sm:left-6 sm:top-6">
            <button
              type="button"
              onClick={() => onStep(-1)}
              className="grid h-9 w-9 place-items-center rounded-full border border-paper/25 bg-night/70 text-paper-soft transition hover:border-paper/70 grid-cols-1"
              aria-label="Previous frame"
            >
              ←
            </button>
            <button
              type="button"
              onClick={() => onStep(1)}
              className="grid h-9 w-9 place-items-center rounded-full border border-paper/25 bg-night/70 text-paper-soft transition hover:border-paper/70 grid-cols-1"
              aria-label="Next frame"
            >
              →
            </button>
            <span className="ml-1 font-mono text-[11px] text-paper/70 sm:hidden">
              {pad2(frame.index)} / {pad2(ALL_FRAMES.length)}
            </span>
          </div>
        </div>

        <aside className="scroll-thin w-full overflow-y-auto border-t border-rule bg-paper-soft p-5 sm:p-7 lg:w-[356px] lg:border-l lg:border-t-0 xl:w-[388px]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="eyebrow text-ink-mute">
                frame {pad2(frame.index)} / {pad2(ALL_FRAMES.length)}
              </p>
              <h3 className="display mt-2 text-[34px] leading-none">{frame.key}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-ink/20 text-lg leading-none text-ink-soft transition hover:border-ink/60 hover:text-ink grid-cols-1"
            >
              ×
            </button>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              className="chip"
              data-active={boxes}
              onClick={() => setBoxes((v) => !v)}
              aria-pressed={boxes}
            >
              boxes {boxes ? "on" : "off"}
            </button>
            <button
              type="button"
              className="chip"
              data-active={labels}
              onClick={() => setLabels((v) => !v)}
              aria-pressed={labels}
              disabled={!boxes}
            >
              labels {labels ? "on" : "off"}
            </button>
          </div>

          <div className="mt-6 border-t border-rule-soft pt-4">
            <p className="eyebrow text-ink-mute">Objects in this frame</p>
            <ul className="mt-3 space-y-2">
              {sortedClassCounts(frame).map(({ name, count }) => (
                <li key={name} className="flex items-center gap-2.5 text-[13.5px]">
                  <span className="dot" style={{ background: CLASS_COLOR[name] }} />
                  <span style={{ color: CLASS_INK[name] }} className="font-mono text-[12px]">
                    {name}
                  </span>
                  <span className="ml-auto font-mono text-[12px] text-ink-soft tabular">{count}</span>
                </li>
              ))}
              {frame.objects === 0 && <li className="text-[13px] text-ink-mute">No boxes.</li>}
            </ul>
          </div>

          <div className="mt-6 border-t border-rule-soft pt-4">
            <p className="eyebrow text-ink-mute">Review trail</p>
            <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
              {[
                { k: "proposed", v: frame.review.candidates, hint: "AI candidates" },
                { k: "kept", v: frame.review.kept, hint: "candidates kept" },
                { k: "re-labelled", v: frame.review.relabelled, hint: "class corrected" },
                { k: "hand-drawn", v: frame.review.added, hint: "manual boxes" },
              ].map((cell) => (
                <div key={cell.k} className="rounded-[2px] border border-rule-soft bg-paper/60 px-2 py-2.5">
                  <dd className="display text-[26px] leading-none tabular">{cell.v}</dd>
                  <dt className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-mute">
                    {cell.k}
                  </dt>
                </div>
              ))}
            </dl>
            <p className="mt-2.5 text-[12px] leading-relaxed text-ink-mute">
              {frame.review.dropped} weak or false candidate{frame.review.dropped === 1 ? "" : "s"} dropped. The
              boxes that survived are the ones you see.
            </p>
          </div>

          <div className="mt-6 border-t border-rule-soft pt-4">
            <p className="eyebrow text-ink-mute">Label file</p>
            <div className="term scroll-thin mt-3 overflow-x-auto rounded-[2px] p-3.5">
              <div className="term-dim">labels/{frame.key}.txt</div>
              {lines.slice(0, 8).map((line, i) => (
                <div key={i} className="whitespace-nowrap">
                  <span style={{ color: CLASS_COLOR[frame.boxes[i].c] }}>●</span>{" "}
                  <span style={{ color: CLASS_COLOR[frame.boxes[i].c] }}>
                    {CLASS_SHORT[frame.boxes[i].c].padEnd(13, "\u00a0")}
                  </span>{" "}
                  {line.split(" ").slice(1).join(" ")}
                </div>
              ))}
              {lines.length > 8 && <div className="term-dim">… {lines.length - 8} more lines</div>}
            </div>
            <p className="mt-2 text-[12px] text-ink-mute">
              Exported frame: {frame.size.w} × {frame.size.h} px. Classes: 0 car, 1 two_wheeler, 2
              auto_rickshaw, 3 bus, 4 truck, 5 pedestrian, 6 traffic_sign.
            </p>
          </div>

          <div className="mt-6 border-t border-rule-soft pt-4 text-[12.5px] leading-relaxed text-ink-soft">
            <p>
              <span className="eyebrow mr-2 text-ink-mute">Privacy</span>
              {frame.privacy.faces + frame.privacy.plates === 0
                ? "no faces or plates visible"
                : `${frame.privacy.faces} face${frame.privacy.faces === 1 ? "" : "s"} and ${frame.privacy.plates} number plate${frame.privacy.plates === 1 ? "" : "s"} blurred before export`}
              .
            </p>
            <p className="mt-2">
              <span className="eyebrow mr-2 text-ink-mute">Photo</span>
              {frame.credit.photographer}
              {" · "}
              <a
                href={frame.credit.page}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-ink/30 underline-offset-2 hover:decoration-vermilion hover:text-vermilion"
              >
                Pexels #{frame.credit.pexelsId} ↗
              </a>
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
