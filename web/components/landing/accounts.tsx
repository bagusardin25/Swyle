"use client";

import { useRef } from "react";
import { clamp, span, useScrub } from "@/lib/scroll";
import { TEAM } from "@/lib/team";
import type { TeammateId } from "@/lib/types";
import { Figures } from "../figures";
import { Reveal } from "./motion";

const SIDES: { id: TeammateId; title: string; rows: string[][] }[] = [
  { id: "kiki", title: "Your TikTok", rows: [["Opening on the result keeps people longer.", "4 of your last 5 clips"], ["One-sentence captions get saved more.", "Testing on Monday"], ["Seven hashtags beat three.", "Dropped. No difference in 9 posts"]] },
  { id: "priya", title: "Your LinkedIn", rows: [["Opening with a question works for you here.", "Both posts you approved"], ["Teaching something reaches further than announcing.", "LinkedIn says so"], ["Photo talk only? They scroll.", "3 posts, still testing"]] },
];

export function Accounts() {
  const hill = useRef<HTMLDivElement>(null), halves = useRef<HTMLDivElement>(null), sides = useRef<(HTMLDivElement | null)[]>([]);
  useScrub(hill, ({ top, height, screen }) => { const node = hill.current?.firstElementChild as HTMLElement | null; if (node) node.style.transform = `scale3d(1, ${clamp((top + height) / screen)}, 1)`; });
  // Two very different rooms close in from either side and meet in the middle.
  useScrub(halves, ({ top, screen }) => { const p = span(screen - top, 0, screen * 0.72); sides.current.forEach((side, index) => { if (side) side.style.transform = `translate3d(${(index ? 1 : -1) * (1 - p) * 46}%, 0, 0)`; }); });
  return (
    <section aria-labelledby="accounts" className="relative z-20 bg-paper">
      <div ref={hill} aria-hidden="true" className="absolute inset-x-[-6%] bottom-full -mb-px h-[9vw]"><div className="size-full origin-bottom rounded-[50%_50%_0_0/100%_100%_0_0] bg-paper will-change-transform" /></div>
      <div className="overflow-x-clip px-4 py-16 sm:px-8 sm:py-24">
        <h2 id="accounts" className="title text-[clamp(2.75rem,6.5vw,6rem)]"><Reveal as="span" from="left" className="block">Your TikTok</Reveal> <Reveal as="span" from="right" delay={120} className="block">isn’t your LinkedIn</Reveal></h2>
        <Reveal delay={220}><p className="mt-5 max-w-xl text-xl">Connect the accounts you choose. Each one gets its own memory of what your people do there, and you can make it forget.</p></Reveal>
      </div>
      <div ref={halves} className="grid overflow-x-clip md:grid-cols-2">
        {SIDES.map(({ id, title, rows }, side) => (
          <div key={id} ref={(node) => { sides.current[side] = node; }} style={{ background: TEAM[id].stage, color: TEAM[id].onStage }} className="flex flex-col px-4 pt-8 will-change-transform sm:px-8">
            <h3 className="title text-4xl">{title}</h3>
            <ul className="mt-5 divide-y-2 divide-current/20">{rows.map(([text, proof], index) => <li key={text} className="py-4"><Reveal from="up" delay={index * 90}><p className={`text-xl font-semibold ${proof.startsWith("Dropped") ? "line-through decoration-2" : ""}`}>{text}</p><p>{proof}</p></Reveal></li>)}</ul>
            <Figures ids={[id]} label={`${TEAM[id].name}, who looks after ${title.replace("Your ", "")}`} className="mt-auto h-[18rem] sm:h-[22rem]" />
          </div>
        ))}
      </div>
    </section>
  );
}
