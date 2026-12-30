import {
  CLASS_COLOR,
  CLASS_INK,
  CLASS_ORDER,
  dataset,
  frameSrc,
  framesWithClass,
  pad2,
  type ClassName,
} from "../lib/data";
import { BoxOverlay } from "./FrameView";

const HERO_KEY = "india_road_01";
const heroFrame = dataset.frames.find((f) => f.key === HERO_KEY)!;
const T = dataset.totals;

export default function Hero() {
  const heroLines = heroFrame.boxes.slice(0, 4).map((b) => {
    const id = CLASS_ORDER.indexOf(b.c);
    return { id, c: b.c, text: `${b.cx.toFixed(3)} ${b.cy.toFixed(3)} ${b.w.toFixed(3)} ${b.h.toFixed(3)}` };
  });

  return (
    <header id="top" className="relative overflow-hidden border-b border-rule">
      <div className="graph-paper pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative mx-auto max-w-[1240px] px-5 pb-16 pt-28 sm:px-8 lg:px-12 lg:pb-24 lg:pt-36">
        <div className="grid items-center gap-14 lg:grid-cols-12 lg:gap-8 grid-cols-1">
          <div className="min-w-0 lg:col-span-7">
            <p className="eyebrow flex items-center gap-2.5 text-ink-soft">
              <span className="dot bg-marigold" />
              openly licensed photos
              <span className="text-ink-mute">/</span>
              yolo export
              <span className="text-ink-mute">/</span>
              release {dataset.release}
            </p>

            <h1 className="display mt-6 text-[50px] leading-[0.92] sm:text-[76px] lg:text-[88px] xl:text-[98px]">
              Indian roads,
              <br />
              boxed and
              <br />
              <span className="relative inline-block italic">
                accountable.
                <span
                  aria-hidden="true"
                  className="absolute -inset-x-3 -inset-y-1.5 -rotate-[0.7deg] border-[1.5px] border-vermilion sm:-inset-x-4"
                />
                <span
                  aria-hidden="true"
                  className="absolute -top-6 right-0 translate-x-2 bg-vermilion px-1.5 py-[3px] font-mono text-[9.5px] not-italic leading-none tracking-[0.08em] text-paper-soft sm:-top-7 sm:text-[10.5px]"
                >
                  0 errors found
                </span>
              </span>
            </h1>

            <p className="mt-8 max-w-[50ch] text-[16px] leading-relaxed text-ink-soft sm:text-[17px]">
              A 30-frame slice of Indian traffic — cars, two-wheelers, auto-rickshaws, buses,
              trucks, pedestrians and road signs — labelled in YOLO format, privacy-blurred before
              export, and audited by a script that fails loudly.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-3">
              <a href="#frames" className="btn btn-dark">
                Explore the {T.images} frames <span aria-hidden="true">↓</span>
              </a>
              <a href="#guidelines" className="btn btn-line">
                The labelling rules
              </a>
              <a href="#checker" className="btn btn-ghost font-mono text-[13px]">
                check_annotations.py →
              </a>
            </div>

            <dl className="mt-11 grid grid-cols-2 gap-y-6 border-t border-rule pt-6 sm:grid-cols-4">
              {[
                { v: pad2(T.images), k: "frames exported" },
                { v: String(T.objects), k: "boxes in yolo format" },
                { v: pad2(T.classes), k: "classes, fixed order" },
                { v: pad2(T.errors), k: "checker errors" },
              ].map((s) => (
                <div key={s.k}>
                  <dd className="display text-[42px] leading-none tabular">{s.v}</dd>
                  <dt className="mt-2 max-w-[13ch] font-mono text-[10px] uppercase leading-[1.5] tracking-[0.1em] text-ink-mute">
                    {s.k}
                  </dt>
                </div>
              ))}
            </dl>
          </div>

          <div className="relative min-w-0 lg:col-span-5">
            <div className="sheet relative mx-auto max-w-[460px] rotate-[0.5deg] p-2.5 pb-0 sm:ml-auto sm:mr-0">
              <div className="relative overflow-hidden bg-night">
                <img
                  src={frameSrc(heroFrame.key)}
                  alt={`Road scene ${heroFrame.key}: ${heroFrame.objects} boxed objects`}
                  className="block h-auto w-full"
                  loading="eager"
                  draggable={false}
                />
                <BoxOverlay frame={heroFrame} showLabels animate />
              </div>
              <div className="flex items-baseline justify-between gap-3 px-1 py-3 font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-mute">
                <span>frame {pad2(heroFrame.index)} · {heroFrame.objects} boxes</span>
                <span>{Object.keys(heroFrame.groups).length} classes</span>
              </div>
            </div>

            <div className="term relative z-10 mt-4 w-full max-w-[330px] -rotate-1 rounded-[2px] p-4 shadow-[0_22px_40px_-24px_rgba(20,32,28,0.8)] sm:absolute sm:-bottom-12 sm:-left-6 sm:mt-0">
              <div className="term-dim">labels/{heroFrame.key}.txt</div>
              {heroLines.map((l, i) => (
                <div key={i} className="whitespace-nowrap">
                  <span style={{ color: CLASS_COLOR[l.c] }}>●</span>{" "}
                  <span className="term-dim">{l.id}</span> {l.text}
                </div>
              ))}
              <div className="term-dim">
                … {heroFrame.objects - heroLines.length} more lines,{" "}
                {heroFrame.review.candidates} candidates reviewed
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

export function ClassStrip({ onPick }: { onPick: (c: ClassName) => void }) {
  return (
    <div className="border-b border-rule bg-paper-soft/70">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-5 py-6 sm:px-8 lg:flex-row lg:items-center lg:gap-8 lg:px-12">
        <p className="eyebrow shrink-0 text-ink-mute">
          Seven classes
          <span className="mt-2 block max-w-[24ch] font-sans text-[12.5px] normal-case leading-snug tracking-normal text-ink-soft">
            One schema for the whole set. Pick a class to filter the frames.
          </span>
        </p>
        <div className="flex flex-wrap gap-x-2.5 gap-y-2.5 lg:ml-auto lg:justify-end">
          {CLASS_ORDER.map((name) => {
            const meta = dataset.classes.find((c) => c.name === name)!;
            return (
              <button
                key={name}
                type="button"
                onClick={() => onPick(name)}
                className="group inline-flex items-baseline gap-2 rounded-[2px] border border-ink/12 bg-paper px-3 py-2 text-left transition hover:-translate-y-[1px] hover:border-ink/40"
                style={{ borderColor: "rgba(20,32,28,0.12)" }}
                title={`${framesWithClass(name)} frames, ${meta.count} boxes`}
              >
                <span className="dot translate-y-[-1px]" style={{ background: CLASS_COLOR[name] }} />
                <span className="font-mono text-[12px]" style={{ color: CLASS_INK[name] }}>
                  {name}
                </span>
                <span className="font-mono text-[12px] tabular text-ink">{meta.count}</span>
                <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-mute">
                  {framesWithClass(name)} fr
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
