"use client";

import { type CSSProperties, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { clamp, useScrub } from "@/lib/scroll";
import { TEAM, TEAM_ORDER } from "@/lib/team";
import type { TeammateId } from "@/lib/types";
import { Figures } from "../figures";
import { Face } from "../ui";
import { Reveal, useSeen, Words } from "./motion";

/** An open panel is this many closed ones wide. */
const OPEN = 11, UNIT = 100 / (TEAM_ORDER.length - 1 + OPEN);
const left = (index: number, open: number) => (index + (index > open ? OPEN - 1 : 0)) * UNIT;

function Detail({ id, leaving }: { id: TeammateId; leaving?: boolean }) {
  const mate = TEAM[id], index = TEAM_ORDER.indexOf(id);
  return (
    <div data-leaving={leaving || undefined} aria-hidden={leaving} style={{ "--l": `${left(index, index)}%`, "--w": `${OPEN * UNIT}%`, color: mate.onStage } as CSSProperties} className={`detail grid content-start gap-x-8 gap-y-4 px-5 pt-6 sm:grid-cols-2 sm:px-8 lg:absolute lg:z-20 lg:left-[var(--l)] lg:top-0 lg:w-[var(--w)] lg:px-9 lg:pt-9 ${leaving ? "absolute inset-x-0 top-0" : "relative"}`}>
      <h3><span className="line"><span className="poster block text-[clamp(3.6rem,6vw,6rem)]">{mate.name}</span></span><span className="line"><span className="block text-xl font-semibold">{mate.role}</span></span></h3>
      <div className="grid content-start gap-3"><p className="line"><span className="block text-xl leading-snug"><strong>{mate.thing}.</strong> {mate.means}</span></p><p className="line"><span className="title block text-[clamp(1.4rem,1.9vw,1.75rem)]">“{mate.line}”</span></p></div>
      <p className="line text-lg sm:col-span-2"><span className="block"><strong>Fights for</strong> {mate.fights}. <strong>Won’t accept</strong> {mate.refuses.replace(/^to /, "having to ")}.</span></p>
    </div>
  );
}

export function Team() {
  const [open, setOpen] = useState<TeammateId>("juno"), [last, setLast] = useState<TeammateId | null>(null);
  const bars = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), chips = useRef<HTMLDivElement>(null);
  const seen = useSeen(stage, 0.5), at = TEAM_ORDER.indexOf(open);
  // The page rises in twelve bars, one for each of them.
  useScrub(bars, ({ top, height, screen }) => { const p = clamp((screen - top) / (screen * 0.42 + height)); [...(bars.current?.children ?? [])].forEach((bar, index) => { const late = Math.abs(((index * 7) % 12) - 5.5) / 5.5 * 0.42; (bar as HTMLElement).style.transform = `scale3d(1, ${clamp((p - late) / 0.55) ** 1.5}, 1)`; }); });
  useEffect(() => { if (!last) return; const timer = setTimeout(() => setLast(null), 260); return () => clearTimeout(timer); }, [last]);
  useEffect(() => { const row = chips.current, chip = row?.children[at] as HTMLElement | undefined; if (row && chip) row.scrollTo({ left: chip.offsetLeft - row.clientWidth / 2 + chip.clientWidth / 2, behavior: "smooth" }); }, [at]);
  const show = (id: TeammateId) => { if (id === open) return; setLast(open); setOpen(id); };
  const keys = (event: KeyboardEvent) => { const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0; if (!step) return; event.preventDefault(); const next = TEAM_ORDER[(at + step + TEAM_ORDER.length) % TEAM_ORDER.length]; show(next); (event.currentTarget.children[TEAM_ORDER.indexOf(next)] as HTMLElement).focus(); };
  const tab = (id: TeammateId) => ({ role: "tab", "aria-selected": id === open, "aria-controls": "mate", tabIndex: id === open ? 0 : -1, onClick: () => show(id) }) as const;

  return (
    <section aria-labelledby="team" className="relative z-20 bg-paper pt-20 sm:pt-28">
      <div ref={bars} aria-hidden="true" className="absolute inset-x-0 bottom-full -mb-px grid h-[24svh] grid-cols-12">{TEAM_ORDER.map((id) => <span key={id} className="-mx-px block origin-bottom border-t-[14px] bg-paper will-change-transform" style={{ borderColor: TEAM[id].color, transform: "scale3d(1, 0, 1)" }} />)}</div>
      <div className="grid gap-4 px-4 pb-10 sm:px-8 lg:grid-cols-[1.9fr_1fr] lg:items-end">
        <Words id="team" className="title text-[clamp(2.75rem,6.5vw,6rem)]">Close the laptop. Your desk keeps working</Words>
        <Reveal from="settle" delay={250}><p className="max-w-md text-xl lg:justify-self-end">Twelve things from your desk wake up and argue over your video. The scissors want it shorter. The magnifying glass wants proof. Go on, poke one.</p></Reveal>
      </div>

      <div ref={stage} data-seen={seen || undefined} className="team relative overflow-hidden transition-[background-color] duration-500 lg:h-[clamp(43rem,92svh,54rem)]" style={{ backgroundColor: TEAM[open].stage }}>
        <div ref={chips} role="tablist" aria-label="The team" onKeyDown={keys} className="relative z-20 flex overflow-x-auto [scrollbar-width:none] lg:hidden">
          {TEAM_ORDER.map((id) => <button key={id} {...tab(id)} style={{ background: TEAM[id].color, color: TEAM[id].on }} className={`flex min-w-[5.6rem] flex-col items-center gap-1 pb-2.5 pt-3 font-bold focus-visible:-outline-offset-4 ${id === open ? "shadow-[inset_0_-6px_0_#17121c]" : ""}`}><Face id={id} size={44} />{TEAM[id].name}</button>)}
        </div>
        <div role="tablist" aria-label="The team" onKeyDown={keys} className="absolute inset-0 hidden lg:block">
          {TEAM_ORDER.map((id, index) => {
            const item = TEAM[id], on = id === open;
            return (
              <button key={id} {...tab(id)} aria-label={item.name} style={{ left: `${left(index, at)}%`, width: `${(on ? OPEN : 1) * UNIT + 0.05}%`, backgroundColor: on ? item.stage : item.color, color: item.on, "--delay": `${Math.abs(index - 5.5) * 60}ms` } as CSSProperties} className={`panel group absolute inset-y-0 overflow-hidden focus-visible:-outline-offset-4 ${on ? "cursor-default" : ""}`}>
                <span className={`absolute left-0 top-0 flex h-full flex-col items-center justify-between py-6 transition-opacity duration-300 ${on ? "opacity-0" : "opacity-100 delay-200"}`} style={{ width: `calc(100vw * ${UNIT / 100})` }}><span className="poster rotate-180 text-[2rem] transition-transform duration-500 ease-out [writing-mode:vertical-rl] group-hover:translate-y-3">{item.name}</span><Face id={id} size={46} className="transition-transform duration-500 ease-out group-hover:-translate-y-4" /></span>
              </button>
            );
          })}
        </div>
        <div id="mate" role="tabpanel" aria-label={TEAM[open].name} className="pointer-events-none relative z-20 pb-[21rem] lg:static lg:pb-0 [&_p]:pointer-events-auto">
          {last && last !== open && <Detail key={`${last}-leaving`} id={last} leaving />}
          <Detail key={open} id={open} />
        </div>
        <div className="figure pointer-events-none absolute bottom-0 left-0 z-10 h-[20rem] w-full lg:left-[var(--l)] lg:h-[62%] lg:w-[var(--w)]" style={{ "--l": `${left(at, at)}%`, "--w": `${OPEN * UNIT}%` } as CSSProperties}>
          <Figures ids={TEAM_ORDER} active={open} label={`${TEAM[open].name}, ${TEAM[open].thing.toLowerCase()}`} bleed={260} sky={330} className="pointer-events-auto mx-auto h-full max-w-[36rem]" />
        </div>
      </div>
    </section>
  );
}
