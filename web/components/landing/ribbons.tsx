"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LOGOS } from "@/lib/logos";
import { calm, scroll } from "@/lib/scroll";

type Item = { name: string; logo?: keyof typeof LOGOS };
const RIBBONS: { label: string; items: Item[]; color: string; on: string; tilt: number; seconds: number; back?: boolean }[] = [
  { label: "Where your posts go", color: "#ffc91f", on: "#17121c", tilt: -1.6, seconds: 34, items: [{ name: "TikTok", logo: "tiktok" }, { name: "Instagram", logo: "instagram" }, { name: "YouTube", logo: "youtube" }, { name: "Shorts", logo: "shorts" }, { name: "LinkedIn", logo: "linkedin" }, { name: "X", logo: "x" }] },
  { label: "What it runs on", color: "#17121c", on: "#fffdf7", tilt: 1.3, seconds: 44, back: true, items: [{ name: "Minds" }, { name: "Rust", logo: "rust" }, { name: "Claude", logo: "claude" }, { name: "Next.js", logo: "next" }, { name: "PostgreSQL", logo: "postgres" }, { name: "FFmpeg", logo: "ffmpeg" }, { name: "Three.js", logo: "three" }, { name: "React", logo: "react" }] },
];

function Run({ label, items, hidden }: { label: string; items: Item[]; hidden?: boolean }) {
  return (
    <ul aria-hidden={hidden} aria-label={hidden ? undefined : label} className="flex shrink-0 items-center">
      <li className="whitespace-nowrap pl-10 pr-4 text-lg font-semibold sm:pl-14 sm:text-xl">{label}</li>
      {items.map((item) => <li key={item.name} className="group flex items-center gap-3 whitespace-nowrap px-5 sm:gap-4 sm:px-8">{item.logo && <svg viewBox="0 0 24 24" fill="currentColor" className="size-7 shrink-0 transition-transform duration-300 group-hover:-rotate-12 group-hover:scale-125 sm:size-9" aria-hidden="true"><path d={LOGOS[item.logo]} /></svg>}<span className="title text-3xl sm:text-[2.6rem]">{item.name}</span></li>)}
    </ul>
  );
}

/** Two ribbons crossing the page. They run on their own and hurry when you scroll. */
export function Ribbons() {
  const holder = useRef<HTMLElement>(null), tracks = useRef<(HTMLDivElement | null)[]>([]);
  const [paused, setPaused] = useState(false);
  const stop = useRef(false);
  stop.current = paused;
  useEffect(() => {
    if (calm()) { setPaused(true); return; }
    const runs = tracks.current.map((track, index) => track!.animate([{ transform: "translate3d(0,0,0)" }, { transform: "translate3d(-50%,0,0)" }], { duration: RIBBONS[index].seconds * 1000, iterations: Infinity, direction: RIBBONS[index].back ? "reverse" : "normal" }));
    let frame = 0, visible = false; const rate = runs.map(() => 1);
    const tick = () => { runs.forEach((run, index) => { const held = stop.current || tracks.current[index]?.matches(":hover"); const goal = held ? 0 : 1 + Math.min(7, Math.abs(scroll.speed) * 0.16); rate[index] += (goal - rate[index]) * 0.07; run.updatePlaybackRate(Math.max(0.0001, rate[index])); }); if (visible) frame = requestAnimationFrame(tick); };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; runs.forEach((run) => (visible ? run.play() : run.pause())); cancelAnimationFrame(frame); if (visible) frame = requestAnimationFrame(tick); });
    observer.observe(holder.current!);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); runs.forEach((run) => run.cancel()); };
  }, []);
  return (
    <section ref={holder} aria-label="Platforms and tools" className="relative z-20 overflow-x-clip py-16 sm:py-24" style={{ background: "linear-gradient(#fffdf7 50%, #08794e 50%)" }}>
      <div className="grid gap-[max(0.75rem,1.5vw)]">
        {RIBBONS.map((ribbon, index) => (
          <div key={ribbon.label} className="relative -mx-[4vw] overflow-hidden" style={{ background: ribbon.color, color: ribbon.on, transform: `rotate(${ribbon.tilt}deg)`, zIndex: index === 1 ? 1 : 2 }}>
            <div ref={(node) => { tracks.current[index] = node; }} className="flex w-max py-4 will-change-transform sm:py-5">{[0, 1].map((half) => <div key={half} className="flex shrink-0">{Array.from({ length: ribbon.items.length < 5 ? 4 : 2 }, (_, copy) => <Run key={copy} label={ribbon.label} items={ribbon.items} hidden={half + copy > 0} />)}</div>)}</div>
          </div>
        ))}
      </div>
      <button onClick={() => setPaused(!paused)} aria-label={paused ? "Start the ribbons" : "Pause the ribbons"} className="absolute bottom-3 right-4 z-10 grid size-11 place-items-center rounded-full bg-paper text-ink sm:right-8">{paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}</button>
    </section>
  );
}
