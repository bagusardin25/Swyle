"use client";

import { Lock, Play } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Figures } from "@/components/figures";
import { Shell } from "@/components/shell";
import { SourceDialog } from "@/components/source-dialog";
import { Face } from "@/components/ui";
import { clock } from "@/lib/cuts";
import { SAMPLE, why } from "@/lib/api";
import { spareId, useStore } from "@/lib/store";

export default function CutsPage() {
  return <Shell><Cuts /></Shell>;
}

function Cuts() {
  const store = useStore();
  const [source, setSource] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const back = (id: string) => store.pieces.some((piece) => piece.id === spareId(id));
  const left = store.moments.filter((moment) => !moment.used && !back(moment.id));
  const revived = store.moments.filter((moment) => back(moment.id));
  const revive = async (id: string) => { setBusy(id); try { const piece = await store.revive(id); store.say(`“${piece.title}” is in your week as a spare.`); } catch (error) { store.say(why(error, "That didn’t reach the server. Try again in a moment.")); } setBusy(null); };
  if (!store.video) return <div className="grid flex-1 place-items-center p-10 text-center"><div><h1 className="title text-4xl">Nothing on the floor yet</h1><Link href="/studio" className="btn btn-ink mt-5">Give us a video</Link></div></div>;
  return (
    <>
      <section className="on-dark grid items-end overflow-hidden bg-[#1c2b6b] text-paper md:grid-cols-[1.3fr_1fr]"><div className="self-center px-4 py-10 sm:px-8"><h1 className="poster text-[clamp(3.2rem,8vw,7.5rem)]">Left on<br />the floor</h1><p className="mt-4 max-w-md text-xl">Good moments that didn’t earn a place this week. Nothing here is deleted.</p></div><Figures ids={["juno"]} bleed={220} label="Juno, mouth open" className="h-[15rem] md:h-[22rem]" /></section>
      <section className="px-4 py-10 sm:px-8">
        {left.length === 0 ? <div className="py-12 text-center"><h2 className="title text-4xl">The floor is clean</h2><p className="mt-2 text-lg">Every moment found a place.</p></div> : (
          <ul className="grid gap-x-8 gap-y-12 md:grid-cols-2 xl:grid-cols-3">
            {left.map((moment) => {
              const secret = moment.kind === "private";
              return (
                <li key={moment.id} className="flex flex-col">
                  {secret ? <div className="grid aspect-video place-items-center rounded-[20px] bg-ink text-paper"><Lock size={36} /></div> : <button onClick={() => setSource(moment.id)} aria-label={`Play ${moment.title}`} className="group relative overflow-hidden rounded-[20px]"><img src={moment.still} alt="" className="aspect-video w-full object-cover" /><span className="absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-paper text-ink group-hover:scale-105"><Play fill="currentColor" className="ml-1" /></span></button>}
                  <h2 className="title mt-4 text-3xl">{moment.title}</h2><p className="text-soft">{clock(moment.at)}, {Math.round(moment.duration)} seconds</p>
                  <div className="mt-3 flex flex-1 gap-3"><Face id={secret ? "mara" : "idris"} size={40} /><p className="text-lg">{moment.freed ? "You said it’s fine to use. Nobody needed it this week." : moment.why || "It didn’t earn a place this week."}</p></div>
                  {secret ? <p className="mt-4 font-semibold">{moment.freed ? <button className="min-h-11 underline underline-offset-4" onClick={() => store.allow(moment.id, false)}>Keep it private after all</button> : <>Only you can see that this exists.{!SAMPLE && <button className="ml-4 min-h-11 underline underline-offset-4" onClick={() => store.allow(moment.id, true)}>It’s fine to use</button>}</>}</p> : <button className="btn btn-ink mt-4 self-start" disabled={busy !== null} onClick={() => revive(moment.id)}>{busy !== moment.id ? "Bring it back" : SAMPLE ? "Bringing it back" : "Juno’s cutting it, a few minutes"}</button>}
                </li>
              );
            })}
          </ul>
        )}
        {revived.length > 0 && <div className="mt-14 border-t-2 border-ink pt-6"><h2 className="title text-2xl">Back in your week</h2><ul className="mt-3 flex flex-wrap gap-3">{revived.map((moment) => <li key={moment.id}><Link className="btn btn-line" href={`/week?post=${spareId(moment.id)}`}>{moment.title}</Link></li>)}</ul></div>}
      </section>
      <SourceDialog momentId={source} onClose={() => setSource(null)} />
    </>
  );
}
