"use client";

import { type CSSProperties, useMemo, useRef, useState } from "react";
import { applyChange, type Change } from "@/lib/corrections";
import { APPROVED_BEFORE, PIECES } from "@/lib/sample";
import { clamp, useScrub } from "@/lib/scroll";
import { PLATFORM } from "@/lib/team";
import { Figures } from "../figures";
import { Poster, Reveal, useSeen } from "./motion";

const SAY: { said: string; change: Change }[] = [
  { said: "Never say “free”.", change: { do: "ban", phrase: "free" } },
  { said: "Don’t start with a question.", change: { do: "no-question-opening" } },
  { said: "No exclamation marks.", change: { do: "no-exclamation" } },
];
const parts = (text: string) => text.replace(/\n+/g, " ").match(/[^.!?]+[.!?]*/g) ?? [text];

export function Memory() {
  const [chosen, setChosen] = useState(0);
  const section = useRef<HTMLElement>(null), title = useRef<HTMLHeadingElement>(null), list = useRef<HTMLUListElement>(null), thread = useRef<SVGPathElement>(null);
  const seen = useSeen(title), read = useSeen(list, 0.6);
  const touched = useMemo(() => [...PIECES, ...APPROVED_BEFORE].flatMap((piece) => { const { changes } = applyChange(piece, SAY[chosen].change); return changes.length ? [{ piece, change: changes[0], old: !piece.day }] : []; }).slice(0, 4), [chosen]);
  // Odette's thread runs through the page as you read it.
  useScrub(section, ({ top, height, screen }) => { if (thread.current) thread.current.style.strokeDashoffset = String(1 - clamp((screen * 0.85 - top) / (height * 0.95))); });
  return (
    <section ref={section} className="on-dark relative z-10 -mt-px overflow-hidden bg-vera pt-4 text-paper">
      <svg aria-hidden="true" viewBox="0 0 1440 1000" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full"><path ref={thread} pathLength={1} d="M1500 90 C1300 -40 1180 330 930 330 S600 330 612 520 S720 800 560 850 S400 760 330 870" fill="none" stroke="#ff7ab8" strokeWidth="11" strokeLinecap="round" style={{ strokeDasharray: 1, strokeDashoffset: 1 }} /></svg>
      <h2 ref={title} className="relative px-3 sm:px-6"><Poster lines={["Say it once"]} from={["stretch"]} height="clamp(6rem, 25vw, 24rem)" seen={seen} /></h2>
      <div className="relative grid gap-8 px-4 pb-24 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="flex flex-col">
          <Reveal from="wipe"><p className="max-w-md text-xl font-semibold">Correct one post and the whole team remembers. Before it becomes a rule, it’s tried on everything you ever approved.</p></Reveal>
          <Reveal from="left" delay={180} className="mt-5"><div className="flex flex-wrap gap-2" role="group" aria-label="Try a correction">{SAY.map((item, index) => <button key={item.said} aria-pressed={chosen === index} onClick={() => setChosen(index)} className={`btn ${chosen === index ? "bg-pink text-ink" : "btn-line bg-vera"}`}>{item.said}</button>)}</div></Reveal>
          <Figures ids={["odette"]} label="Odette, a spool of pink thread with a loose end" className="mt-auto h-[17rem] lg:h-[24rem]" zoom={1.05} bleed={160} cue={chosen} />
        </div>
        <ul ref={list} data-seen={read || undefined} className="grid content-start gap-3" aria-live="polite">
          {touched.map(({ piece, change, old }, index) => (
            <li key={`${piece.id}-${chosen}`} className="card rounded-[20px] bg-paper p-5 text-ink sm:p-6" style={{ "--delay": `${index * 110}ms` } as CSSProperties}>
              <p className="flex justify-between gap-3 font-semibold text-soft"><span>{PLATFORM[piece.platform].name}{piece.day && `, ${piece.day}`}</span>{old && <span className="text-idris">You approved this. Ask first</span>}</p>
              <p className="mt-2 text-xl leading-snug">{parts(change.before).slice(0, 4).map((part, at) => <span key={at} className={change.after.replace(/\n+/g, " ").includes(part.trim()) ? "" : "strike"}>{part}</span>)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
