"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

type Line = { box: HTMLElement; line: HTMLElement; height: string; /** What the last fit saw and settled on. */ before?: { room: number; widest: number; size: string; stretch: number } };
type Job = { item: Line; room: number; low: number; high: number; /** Widths at both ends. */ least: number; above: number; next: number; /** Width at full stretch, to notice a new font. */ most: number };
const waiting = new Set<Line>();
let asked = false;

const stretchTo = (line: HTMLElement, stretch: number) => { line.style.fontVariationSettings = `"wdth" ${stretch}`; };
/** All lines change first and are read together, so one layout serves every line on the page. */
function measure(jobs: Job[], stretch: (job: Job) => number) {
  jobs.forEach((job) => stretchTo(job.item.line, stretch(job)));
  return jobs.map(({ item }) => item.line.offsetWidth);
}

/**
 * Fits every waiting line in step. Each new stretch makes the browser build that lettering from scratch,
 * so it aims for the right one from the two widths it knows, and gets there in a few tries.
 */
function fitAll() {
  asked = false;
  const all = [...waiting]; waiting.clear();
  all.forEach(({ line, height }) => { line.style.fontSize = height; });
  let jobs: Job[] = all.map((item) => ({ item, room: item.box.clientWidth, low: 50, high: 150, least: 0, above: 0, next: 0, most: 0 })).filter(({ room }) => room);
  const settle = ({ item, room, most }: Job, stretch: number, size = item.height) => { stretchTo(item.line, stretch); item.line.style.fontSize = size; item.before = { room, widest: most, size, stretch }; };

  measure(jobs, ({ high }) => high).forEach((width, index) => { jobs[index].most = jobs[index].above = width; });
  jobs = jobs.filter((job) => {
    const { before } = job.item;
    if (before && before.room === job.room && before.widest === job.most) { settle(job, before.stretch, before.size); return false; }
    if (job.most <= job.room) { settle(job, job.high); return false; }
    return true;
  });
  measure(jobs, ({ low }) => low).forEach((width, index) => { jobs[index].least = width; });
  jobs = jobs.filter((job) => { if (job.least < job.room) return true; settle(job, job.low, job.least > job.room ? `calc(${job.item.height} * ${(job.room / job.least) * 0.998})` : undefined); return false; });

  for (let step = 0; jobs.length && step < 9; step++) {
    // Every third try halves what is left, in case the font doesn't widen evenly.
    jobs.forEach((job) => { job.next = step % 3 === 2 ? (job.low + job.high) / 2 : job.low + (job.high - job.low) * ((job.room - 0.5 - job.least) / (job.above - job.least)); });
    const widths = measure(jobs, ({ next }) => next);
    jobs = jobs.filter((job, index) => {
      if (widths[index] > job.room) { job.high = job.next; job.above = widths[index]; } else { job.low = job.next; job.least = widths[index]; }
      if (job.room - job.least > Math.max(1, job.room * 0.001) && step < 8) return true;
      settle(job, job.low); return false;
    });
  }
}

/**
 * A headline line that fills its container exactly. The type is stretched or squeezed first
 * (the font's own width axis), and only resized when that is not enough.
 */
export function FitLine({ children, height, className = "" }: { children: string; height: string; className?: string }) {
  const outer = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  useIsoLayoutEffect(() => {
    const box = outer.current, line = inner.current;
    if (!box || !line) return;
    // A microtask still runs before the page is painted, and by then every line of this render has asked.
    const item: Line = { box, line, height }, fit = () => { waiting.add(item); if (!asked) { asked = true; queueMicrotask(fitAll); } };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    // The first fit may have measured the stand-in font. On a slow laptop the real one can arrive seconds later.
    document.fonts?.ready.then(fit);
    document.fonts?.addEventListener("loadingdone", fit);
    return () => { waiting.delete(item); observer.disconnect(); document.fonts?.removeEventListener("loadingdone", fit); };
  }, [children, height]);
  return <span ref={outer} className={`block w-full overflow-visible ${className}`}><span ref={inner} className="inline-block origin-left whitespace-nowrap" style={{ fontSize: height }}>{children}</span></span>;
}
