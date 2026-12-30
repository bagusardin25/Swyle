"use client";

import Link from "next/link";
import { useRef } from "react";
import { PIECES } from "@/lib/sample";
import { clamp, useScrub } from "@/lib/scroll";
import { Poster, Reveal, useSeen } from "./motion";

export function Finish() {
  const section = useRef<HTMLElement>(null), title = useRef<HTMLHeadingElement>(null), dome = useRef<HTMLDivElement>(null), lines = useRef<(HTMLSpanElement | null)[]>([]), wall = useRef<HTMLUListElement>(null);
  const seen = useSeen(title);
  const videos = PIECES.filter((piece) => piece.kind !== "text");
  useScrub(section, ({ top, screen }) => {
    const p = clamp(top / screen);
    if (dome.current) dome.current.style.transform = `scale3d(1, ${Math.sin(Math.PI * (1 - p) * 0.9)}, 1)`;
    lines.current.forEach((line, index) => { if (line) line.style.transform = `translate3d(${(index ? 1 : -1) * p * 9}%, 0, 0)`; });
  });
  // The week fans out from one pile into seven days.
  useScrub(wall, ({ top, screen }) => { const p = clamp((screen - top) / (screen * 0.62)), eased = 1 - (1 - p) ** 3; [...(wall.current?.children ?? [])].forEach((node, index) => { const away = (1.5 - index) * (1 - eased); (node as HTMLElement).style.transform = `translate3d(${away * 62}%, ${(1 - eased) * 60}px, 0) rotate(${away * -7}deg)`; }); });
  return (
    <section ref={section} className="on-dark relative z-20 bg-[#2f5bff] pt-6 text-paper">
      <div ref={dome} aria-hidden="true" className="absolute inset-x-0 bottom-full -mb-px h-[9vw] origin-bottom bg-[#2f5bff] will-change-transform [clip-path:polygon(0_100%,100%_0,100%_100%)]" />
      <div className="overflow-x-clip">
        <h2 ref={title} className="px-3 sm:px-6"><Poster lines={["One video in", "a week out"]} from={["left", "right"]} height="clamp(5rem, 19vw, 20rem)" seen={seen} refs={lines} /></h2>
        <div className="grid gap-10 px-4 pb-14 pt-6 sm:px-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <ul ref={wall} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {videos.map((piece) => <li key={piece.id} className="will-change-transform"><Link href={`/week?post=${piece.id}`} className="group relative block overflow-hidden rounded-[20px]"><img src={piece.kind === "video" ? piece.poster : piece.kind === "slides" ? piece.slides[1].image : ""} alt="" className="aspect-[9/14] w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.07]" /><span className="absolute inset-x-0 bottom-0 bg-ink/70 p-3"><strong className="poster text-2xl">{piece.day}</strong><span className="block text-sm font-semibold">{piece.title}</span></span></Link></li>)}
          </ul>
          <Reveal from="right" className="grid gap-4 lg:w-72"><p className="text-xl font-semibold">Look through a finished week, change something, and see who listens.</p><Link href="/week" className="btn btn-paper min-h-14 text-xl">Open the sample week</Link><Link href="/start" className="btn btn-line min-h-14 text-lg">Start with your own video</Link></Reveal>
        </div>
        <footer className="flex flex-wrap justify-between gap-3 border-t-2 border-paper/30 px-4 py-5 sm:px-8"><span>Swyle, for people who make everything themselves.</span><span>Rani and this week are a made-up sample. Logos belong to their owners.</span></footer>
      </div>
    </section>
  );
}
