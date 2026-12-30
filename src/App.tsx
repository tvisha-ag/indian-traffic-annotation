import { useEffect, useState } from "react";
import Explorer, { type Filter } from "./components/Explorer";
import Hero, { ClassStrip } from "./components/Hero";
import { Checker, Footer, Guidelines, Method, Provenance, useReveal } from "./components/Sections";
import { dataset, pad2 } from "./lib/data";

const NAV = [
  { id: "frames", label: "Frames" },
  { id: "method", label: "Method" },
  { id: "checker", label: "Checker" },
  { id: "guidelines", label: "Guidelines" },
  { id: "provenance", label: "Provenance" },
];

function Nav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-300 ${
        scrolled
          ? "border-b border-rule bg-paper/90 backdrop-blur-md"
          : "border-b border-transparent bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-6 px-5 sm:px-8 lg:px-12">
        <a href="#top" className="flex items-center gap-2.5" aria-label="Indian Road Annotation Set, back to top">
          <span className="grid h-6 w-6 place-items-center rounded-[2px] border border-ink/45 font-mono text-[10px] leading-none grid-cols-1">
            07
          </span>
          <span className="font-mono text-[12px] tracking-tight">indian-traffic-annotation</span>
        </a>
        <nav
          className="ml-auto hidden items-center gap-6 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft md:flex"
          aria-label="Sections"
        >
          {NAV.map((n) => (
            <a key={n.id} href={`#${n.id}`} className="transition hover:text-ink">
              {n.label}
            </a>
          ))}
        </nav>
        <a
          href="#checker"
          className="ml-auto inline-flex items-center gap-2 rounded-full border border-peacock/30 bg-peacock/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-peacock transition hover:border-peacock/60 md:ml-0"
          title="check_annotations.py result on the current export"
        >
          <span className="dot bg-peacock" />
          pass · {pad2(dataset.totals.errors)} errors
        </a>
      </div>
    </header>
  );
}

export default function App() {
  const [filter, setFilter] = useState<Filter>("all");
  useReveal();

  const pickClass = (name: Filter) => {
    setFilter(name);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => {
      document.getElementById("frames")?.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "start",
      });
    });
  };

  return (
    <div className="min-h-screen bg-paper text-ink">
      <a
        href="#frames"
        className="sr-only rounded-[2px] bg-ink px-4 py-2 text-paper-soft focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50"
      >
        Skip to the frames
      </a>
      <Nav />
      <main>
        <Hero />
        <ClassStrip onPick={pickClass} />
        <Explorer filter={filter} onFilter={setFilter} />
        <Method />
        <Checker />
        <Guidelines />
        <Provenance />
      </main>
      <Footer />
    </div>
  );
}
