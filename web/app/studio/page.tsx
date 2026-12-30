"use client";

import Link from "next/link";
import { Drop } from "@/components/drop";
import { Figures } from "@/components/figures";
import { Shell } from "@/components/shell";
import { Face } from "@/components/ui";
import { SAMPLE } from "@/lib/api";
import { MONDAY_NOTE, VIDEO } from "@/lib/sample";
import { stateOf, useStore } from "@/lib/store";
import { TEAM } from "@/lib/team";

export default function StudioPage() {
  return <Shell><Studio /></Shell>;
}

function Studio() {
  const store = useStore();
  const done = store.pieces.filter((piece) => stateOf(store, piece.id) !== "waiting").length;
  const working = store.run === "running", stuck = store.run === "failed";
  return (
    <>
      <section className="grid overflow-hidden bg-[#ffb8a1] lg:grid-cols-[1fr_minmax(26rem,34rem)]">
        <div className="flex flex-col px-4 pt-8 sm:px-8 lg:pt-12">
          <h1 className="poster text-[clamp(3.6rem,8.4vw,8.5rem)]">What did<br />you film?</h1>
          <Figures ids={["mara", "juno"]} bleed={220} label="Mara the headphones and Juno the scissors, waiting for a video" className="mt-auto h-[14rem] sm:h-[20rem] lg:h-[24rem]" spread={2.9} cue={store.run} />
        </div>
        <div className="relative z-10 px-4 pb-8 sm:px-8 lg:self-center lg:py-10 lg:pl-0"><Drop /></div>
      </section>

      {store.video && <section className="px-4 py-12 sm:px-8" aria-labelledby="this-week">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h2 id="this-week" className="title text-4xl sm:text-5xl">{working ? "They’re on it" : stuck ? "They got interrupted" : !store.pieces.length ? "Nothing in this one stood on its own" : done === store.pieces.length ? "Your week is approved" : `${store.pieces.length - done} ${store.pieces.length - done === 1 ? "post needs" : "posts need"} your yes`}</h2><p className="mt-2 text-lg">{SAMPLE ? `${VIDEO.title}. ${VIDEO.series}.` : store.video.title || "Your new video"}</p></div>
          <Link href={working || stuck ? "/room" : done === store.pieces.length ? "/kit" : "/week"} className="btn btn-ink min-h-13 px-7 text-lg">{working ? "Look in on them" : stuck ? "Pick it up again" : done === store.pieces.length ? "Open the post kit" : "Review the week"}</Link>
        </div>
        {!working && !stuck && (
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
            {store.pieces.map((piece) => {
              const mate = TEAM[piece.expert], yes = stateOf(store, piece.id) !== "waiting";
              const image = piece.kind === "video" ? piece.poster : piece.kind === "slides" ? piece.slides[0].image : null;
              return <li key={piece.id}><Link href={`/week?post=${piece.id}`} style={{ background: mate.color, color: mate.on }} className="flex aspect-[4/5] flex-col overflow-hidden rounded-[20px] transition-transform hover:-translate-y-1"><span className="flex items-center justify-between px-4 pt-3"><strong className="poster text-2xl">{piece.day}</strong><span className="text-sm font-semibold">{yes ? "Approved" : ""}</span></span>{image ? <img src={image} alt="" className="mt-2 min-h-0 flex-1 object-cover" /> : <span className="title flex-1 overflow-hidden px-4 pt-3 text-lg">{piece.kind === "text" ? piece.posts[0].split("\n")[0].slice(0, 70) : ""}</span>}</Link></li>;
            })}
          </ul>
        )}
      </section>}

      {SAMPLE && <section className="grid gap-5 bg-[#dfe6ff] px-4 py-12 sm:grid-cols-[auto_1fr] sm:px-8" aria-labelledby="monday">
        <Face id="nadia" size={88} />
        <div className="max-w-3xl"><h2 id="monday" className="font-bold">Nadia, Monday 08:00</h2><p className="title mt-1 text-[clamp(1.5rem,2.6vw,2.25rem)] !leading-[1.15]">{MONDAY_NOTE}</p><Link href="/results" className="btn btn-ink mt-5">See what she saw</Link></div>
      </section>}
    </>
  );
}
