"use client";

import { type ReactNode, useRef, useState } from "react";
import { clamp, span, useScrub } from "@/lib/scroll";
import { PIECES } from "@/lib/sample";
import type { TeammateId, VideoPiece } from "@/lib/types";
import { Figures } from "../figures";
import { Player } from "../player";
import { Poster } from "./motion";

const joke = PIECES.find((piece) => piece.id === "thu") as VideoPiece;
const ACTS = [
  { who: "sam" as TeammateId, bg: "#c3a0ff", on: "#17121c", lines: ["What about", "my passport?"], phone: ["What", "about my", "passport?"], text: "The best joke in the video, cut out on its own. Sam wasn’t there for the setup, so he leaves after half a second." },
  { who: "juno" as TeammateId, bg: "#1c2b6b", on: "#fffdf7", lines: ["Go back", "eight minutes"], phone: ["Go back", "eight", "minutes"], text: "The joke is at 8:40. The line that makes it funny is at 0:38. Juno finds it and puts it in front." },
  { who: "sam" as TeammateId, bg: "#9fe0d6", on: "#17121c", lines: ["Oh. OK.", "That’s funny"], phone: ["Oh. OK.", "That’s", "funny"], text: "Same joke, ten words of setup. Now it works for someone who has never heard of you." },
];
const CARDS = [["0:38", "flat", "This photo is flat. And the camera isn’t the problem."], ["8:40", "passport", "And that’s why your passport photo looks like that."]];
const phone = "aspect-[9/16] w-full max-w-[10.5rem] sm:h-[58svh] sm:w-auto sm:max-w-none";

/** Three scenes on one stage. Scrolling moves the scenery the whole way, so it never feels stuck. */
export function StrangerTest() {
  const section = useRef<HTMLElement>(null), hill = useRef<HTMLDivElement>(null);
  const lines = [useRef<(HTMLSpanElement | null)[]>([]), useRef<(HTMLSpanElement | null)[]>([]), useRef<(HTMLSpanElement | null)[]>([])];
  const asides = useRef<(HTMLDivElement | null)[]>([]);
  const film = useRef<HTMLDivElement>(null), filmIn = useRef<HTMLDivElement>(null), strip = useRef<HTMLDivElement>(null), holes = useRef<HTMLDivElement>(null);
  const lift = useRef<HTMLDivElement>(null), liftIn = useRef<HTMLDivElement>(null), cap = useRef<HTMLDivElement>(null);
  const early = useRef<HTMLElement>(null), late = useRef<HTMLElement>(null), cast = useRef<HTMLDivElement>(null), ticks = useRef<HTMLDivElement>(null);
  const yaw = useRef(0);
  const [act, setAct] = useState(0);

  useScrub(section, ({ top, height, screen }) => {
    const p = clamp(-top / Math.max(1, height - screen)), w = window.innerWidth;
    const rewind = span(p, 0.24, 0.45), rise = span(p, 0.64, 0.83), swap = span(p, 0.42, 0.6);
    if (hill.current) { const q = clamp(top / screen); hill.current.style.transform = `scale3d(1, ${q * clamp((1 - q) * 5)}, 1)`; }
    // Scene two is pulled in from the right like film; scene three comes up from below.
    if (film.current) film.current.style.transform = `translate3d(${(1 - rewind) * 100}%, 0, 0)`;
    if (filmIn.current) filmIn.current.style.transform = `translate3d(${(rewind - 1) * 100}%, 0, 0)`;
    if (strip.current) strip.current.style.transform = `translate3d(${(1 - rewind) * (w + 90) - 90}px, 0, 0)`;
    if (holes.current) holes.current.style.transform = `translate3d(0, ${((p * 3400) % 64) - 64}px, 0)`;
    if (lift.current) lift.current.style.transform = `translate3d(0, ${(1 - rise) * 100}%, 0)`;
    if (liftIn.current) liftIn.current.style.transform = `translate3d(0, ${(rise - 1) * 100}%, 0)`;
    if (cap.current) { cap.current.style.transform = `translate3d(0, ${(1 - rise) * 100}vh, 0) scale3d(1, ${1 - rise}, 1)`; cap.current.style.visibility = rise > 0 && rise < 1 ? "visible" : "hidden"; }
    const drift = [[p * -13, p * 13], [(1 - rewind) * 26 - span(p, 0.45, 0.83) * 5, (1 - rewind) * 44 + span(p, 0.45, 0.83) * 3], [(1 - rise) * -14 + (p - 0.83) * 8, (1 - rise) * 14 - (p - 0.83) * 8]];
    lines.forEach((set, index) => set.current.forEach((line, row) => { if (line) line.style.transform = `translate3d(${drift[index][row % 2]}%, 0, 0)`; }));
    [p * -9 - rewind * 6, (1 - rewind) * 10 - rise * 8, (1 - rise) * 26].forEach((y, index) => { const node = asides.current[index]; if (node) node.style.transform = `translate3d(0, ${y}%, 0)`; });
    // The setup line slides in ahead of the joke, and the joke makes room.
    if (early.current) { early.current.style.transform = `translate3d(${(1 - swap) * 130}%, 0, 0) rotate(${(1 - swap) * 7}deg)`; early.current.style.opacity = String(clamp(swap * 3)); }
    if (late.current) late.current.style.transform = `translate3d(0, ${(1 - swap) * -(late.current.offsetHeight + 12)}px, 0)`;
    if (cast.current) cast.current.style.transform = `translate3d(${(p - 0.5) * 5}%, 0, 0)`;
    if (ticks.current) ticks.current.style.transform = `scale3d(1, ${p}, 1)`;
    yaw.current = Math.sin(p * Math.PI * 3) * 0.32;
    setAct(rise > 0.5 ? 2 : rewind > 0.55 ? 1 : 0);
  });

  const scene = (index: number, aside: ReactNode) => {
    const now = ACTS[index];
    return (
      <div className={`absolute inset-0 isolate ${index === 1 ? "on-dark" : ""}`} style={{ background: now.bg, color: now.on }} aria-hidden={act !== index} inert={act !== index}>
        <h2 className="px-3 pt-5 sm:px-6 sm:pt-7"><Poster lines={now.lines} height="clamp(4.6rem, 27svh, 18rem)" className="max-sm:hidden" refs={lines[index]} /><Poster lines={now.phone} height="13.5svh" className="sm:hidden" /></h2>
        <p className="px-4 pt-3 text-lg font-semibold leading-snug sm:hidden">{now.text}</p>
        <div ref={(node) => { asides.current[index] = node; }} className="absolute bottom-5 right-4 z-20 flex w-[46%] flex-col items-end gap-4 sm:bottom-8 sm:right-12 sm:w-auto sm:flex-row-reverse">{aside}<p className="hidden max-w-[18rem] text-xl font-semibold leading-snug sm:block sm:self-end">{now.text}</p></div>
      </div>
    );
  };

  return (
    <section ref={section} className="relative z-10 h-[330svh]" style={{ background: ACTS[0].bg }} aria-label="How the stranger test works">
      <div ref={hill} aria-hidden="true" className="absolute inset-x-[-6%] bottom-full -mb-px h-[13vw] origin-bottom rounded-[50%_50%_0_0/100%_100%_0_0]" style={{ background: ACTS[0].bg, transform: "scale3d(1, 0, 1)" }} />
      <div className="sticky top-0 h-svh min-h-[36rem] overflow-hidden">
        {scene(0, <Player src={joke.firstCut!.src} poster="/media/thu-v1.jpg" duration={joke.firstCut!.duration} cuts={joke.firstCut!.cuts} lostAt={0.6} label="First cut" className={phone} />)}
        <div ref={film} className="absolute inset-0 overflow-hidden will-change-transform" style={{ transform: "translate3d(100%, 0, 0)" }}><div ref={filmIn} className="absolute inset-0 will-change-transform">
          {scene(1, <div className="grid w-full content-end gap-3 sm:h-[58svh] sm:w-[22rem]">{CARDS.map(([time, still, said], index) => <figure key={time} ref={index ? late : early} className="overflow-hidden rounded-[20px] bg-paper text-ink will-change-transform"><img src={`/media/src-${still}.jpg`} alt="" className="aspect-[2/1] w-full object-cover object-[50%_60%]" /><figcaption className="p-3 text-sm sm:p-4 sm:text-base"><strong className="tabular-nums">{time}</strong> {said}</figcaption></figure>)}</div>)}
        </div></div>
        <div ref={strip} aria-hidden="true" className="absolute inset-y-0 left-0 z-10 w-[90px] overflow-hidden bg-ink will-change-transform" style={{ transform: "translate3d(110vw, 0, 0)" }}><div ref={holes} className="absolute inset-x-0 -bottom-16 top-0 will-change-transform">{Array.from({ length: 34 }, (_, index) => <span key={index} className="absolute inset-x-3 flex justify-between" style={{ top: index * 64 }}><i className="block h-8 w-4 rounded-[5px] bg-paper" /><i className="block h-8 w-4 rounded-[5px] bg-paper" /></span>)}</div></div>
        <div ref={lift} className="absolute inset-0 overflow-hidden will-change-transform" style={{ transform: "translate3d(0, 100%, 0)" }}><div ref={liftIn} className="absolute inset-0 will-change-transform">
          {scene(2, <Player src={joke.src} poster={joke.poster} duration={joke.duration} cuts={joke.cuts} hook={joke.hook} label="Fixed cut" className={phone} />)}
        </div></div>
        <div ref={cap} aria-hidden="true" className="invisible absolute inset-x-[-6%] top-[-11vw] z-10 h-[11vw] origin-bottom rounded-[50%_50%_0_0/100%_100%_0_0]" style={{ background: ACTS[2].bg }} />
        <div ref={cast} className="pointer-events-none absolute bottom-0 left-0 z-20 h-[42svh] w-[62%] will-change-transform sm:h-[62svh] sm:w-1/2"><Figures ids={["sam", "juno"]} active={ACTS[act].who} label="Sam and Juno, working out why the joke fails" className="pointer-events-auto h-full" bleed={260} progress={yaw} feel={act === 0 ? "puzzled" : act === 2 ? "happy" : undefined} zoom={1.06} shadow={0.3} /></div>
        <div aria-hidden="true" className="absolute inset-y-[38%] right-4 z-20 hidden w-1.5 overflow-hidden rounded-full bg-ink/25 sm:block"><div ref={ticks} className="size-full origin-top rounded-full bg-ink" style={{ transform: "scale3d(1, 0, 1)" }} /></div>
        <p className="sr-only" aria-live="polite">{ACTS[act].lines.join(" ")}. {ACTS[act].text}</p>
      </div>
    </section>
  );
}
