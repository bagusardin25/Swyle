"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { calm, clamp, useScrub } from "@/lib/scroll";
import { Figures } from "../figures";
import { Wordmark } from "../shell";
import { Poster, Reveal } from "./motion";

const PAINTS = [
  { name: "Bubblegum", color: "#ff7ab8" },
  { name: "Tangerine", color: "#ff8a3d" },
  { name: "Mint", color: "#7fdcc6" },
  { name: "Sky", color: "#7cc4ff" },
  { name: "Lime", color: "#c3ea4a" },
];

/**
 * Fresh paint poured from both top corners. It runs down the sides first, drips, meets in the
 * middle and fills the wall. Pouring again before it's dry starts from wherever the paint is.
 */
function usePaint(first: string) {
  const wall = useRef<HTMLDivElement>(null), coat = useRef<SVGPathElement>(null), run = useRef(0), wet = useRef<string | null>(null);
  const pour = (color: string) => {
    const base = wall.current, path = coat.current;
    if (!base || !path) return;
    cancelAnimationFrame(run.current);
    if (wet.current) base.style.backgroundColor = wet.current;
    if (calm()) { base.style.backgroundColor = color; path.setAttribute("d", ""); wet.current = null; return; }
    wet.current = color; path.setAttribute("fill", color);
    const drips = Array.from({ length: 9 }, () => ({ at: Math.random() * 100, wide: 2.2 + Math.random() * 3.4, long: 8 + Math.random() * 20 }));
    const start = performance.now(), lasts = 1500;
    const frame = (now: number) => {
      const t = clamp((now - start) / lasts), points: string[] = [];
      for (let x = 0; x <= 100; x += 1.25) {
        const middle = 1 - Math.abs(x / 50 - 1);              // 0 at the corners, 1 in the centre
        const local = clamp((t * 1.55 - middle * 0.5) / 1.05); // the corners start first
        const fall = local * local * (3 - 2 * local);
        const wave = Math.sin(x * 0.21 + t * 7) * 2.6 + Math.sin(x * 0.47 - t * 5) * 1.4;
        const drip = drips.reduce((sum, item) => sum + item.long * Math.exp(-(((x - item.at) / item.wide) ** 2)), 0);
        points.push(`${x} ${(fall * 118 + (wave + drip) * Math.sin(Math.PI * local)).toFixed(2)}`);
      }
      path.setAttribute("d", `M0 -2 L${points.join(" L")} L100 -2 Z`);
      if (t < 1) run.current = requestAnimationFrame(frame);
      else { base.style.backgroundColor = color; path.setAttribute("d", ""); wet.current = null; }
    };
    run.current = requestAnimationFrame(frame);
  };
  useEffect(() => () => cancelAnimationFrame(run.current), []);
  return { pour, surface: <div ref={wall} aria-hidden="true" className="absolute inset-0" style={{ backgroundColor: first }}><svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full"><path ref={coat} /></svg></div> };
}

export function Hero() {
  const track = useRef<HTMLDivElement>(null), lines = useRef<(HTMLSpanElement | null)[]>([]), sam = useRef<HTMLDivElement>(null);
  const [paint, setPaint] = useState(0), [open, setOpen] = useState(false);
  const { pour, surface } = usePaint(PAINTS[0].color);
  useEffect(() => { const frame = requestAnimationFrame(() => setOpen(true)); return () => cancelAnimationFrame(frame); }, []);
  // The lettering parts while the next page rises, and Sam rides up on its edge.
  useScrub(track, ({ top, screen }) => {
    const p = clamp(-top / screen);
    lines.current.forEach((line, index) => { if (line) line.style.transform = `translate3d(${(index % 2 ? 1 : -1) * p * (14 + index * 5)}%, 0, 0)`; });
    if (sam.current) sam.current.style.transform = `translate3d(0, ${-p * screen}px, 0)`;
  });
  const choose = (index: number) => { if (index === paint) return; setPaint(index); pour(PAINTS[index].color); };
  return (
    <div ref={track} className="relative -mb-[100svh] h-[200svh]">
      <section className="sticky top-[min(0px,calc(100svh-40rem))] flex h-svh min-h-[40rem] flex-col overflow-hidden">
        {surface}
        <header className="relative z-20 flex h-16 shrink-0 items-center justify-between px-4 sm:px-8"><Wordmark /><Link href="/studio" className="btn btn-ink">Open the studio</Link></header>
        <h1 className="relative px-3 pt-2 sm:px-6"><Poster lines={["They’ve never", "seen your", "video"]} from={["left", "right", "up"]} height="clamp(6.2rem, 31svh, 22rem)" seen={open} refs={lines} /></h1>
        <div ref={sam} className="pointer-events-none absolute inset-0 z-10 will-change-transform"><Figures ids={["sam"]} label="Sam, a sleepy yellow emoji who wakes up when you come close" className="pointer-events-auto absolute inset-x-0 bottom-[13.5rem] mx-auto h-[42svh] w-full sm:bottom-32 sm:h-[46svh] sm:max-w-[54rem] lg:bottom-0 lg:h-[76svh]" zoom={1.12} shadow={0.3} cue={paint} /></div>
        <div className="relative z-20 mt-auto grid gap-4 px-4 pb-6 sm:grid-cols-2 sm:items-end sm:px-8 sm:pb-8">
          <Reveal from="left" delay={420} when={open}><p className="max-w-[21rem] text-lg font-semibold leading-snug sm:text-xl">Give Swyle one video and get a week of posts. Sam watches each one first, and he knows nothing about you.</p></Reveal>
          <Reveal from="right" delay={520} when={open} className="flex flex-col gap-4 sm:items-end">
            <div role="radiogroup" aria-label="Repaint the wall" className="-ml-1.5 flex sm:ml-0 sm:-mr-1.5">
              {PAINTS.map((item, index) => (
                <button key={item.name} role="radio" aria-checked={index === paint} aria-label={item.name} title={item.name} tabIndex={index === paint ? 0 : -1} onClick={() => choose(index)}
                  onKeyDown={(event) => { const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0; if (!step) return; event.preventDefault(); const next = (index + step + PAINTS.length) % PAINTS.length; choose(next); (event.currentTarget.parentElement?.children[next] as HTMLElement).focus(); }}
                  className="group grid size-11 place-items-center rounded-full"><span style={{ background: item.color }} className={`block size-7 rounded-[50%_50%_50%_50%/62%_62%_38%_38%] ring-[3px] ring-ink transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-110 ${index === paint ? "scale-[1.22]" : "scale-90"}`} /></button>
              ))}
            </div>
            <Link href="/week?post=thu" className="btn btn-ink min-h-14 self-start px-8 text-xl sm:self-end">See a finished week</Link>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
