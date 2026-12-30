"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Figures } from "@/components/figures";
import { Retention } from "@/components/retention";
import { Shell } from "@/components/shell";
import { Face } from "@/components/ui";
import { api, SAMPLE } from "@/lib/api";
import { MONDAY_NOTE } from "@/lib/sample";
import { useStore } from "@/lib/store";
import { PLATFORM } from "@/lib/team";
import type { Result } from "@/lib/types";

export default function ResultsPage() {
  return <Shell><Results /></Shell>;
}

function Results() {
  const store = useStore();
  const [results, setResults] = useState<Result[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState(0);
  const [shot, setShot] = useState<{ name: string; url: string } | null>(null);
  const [reply, setReply] = useState("");
  const [arguing, setArguing] = useState(false);
  const load = () => { setFailed(false); api.results("last").then(setResults).catch(() => setFailed(true)); };
  useEffect(load, []);
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);
  const result = results?.[chosen];
  const testing = store.accounts.flatMap((item) => item.patterns.filter((pattern) => pattern.status === "testing").map((pattern) => ({ ...pattern, platform: item.platform })));
  const opening = SAMPLE ? MONDAY_NOTE : results?.length ? results[0].drop.lesson : "Nothing to measure yet. Once a post has been up for two days, I’ll tell you where people left.";
  const account = store.accounts.find((item) => item.id === result?.accountId);
  return (
    <>
      <section className="grid items-end overflow-hidden bg-[#ffb8a1] md:grid-cols-[1.5fr_1fr]">
        <div className="self-center px-4 py-10 sm:px-8"><h1 className="font-bold">{SAMPLE ? "Nadia, Monday 08:00" : "Nadia, on your numbers"}</h1><p className="title mt-2 max-w-[30ch] text-[clamp(1.75rem,3.3vw,3.1rem)] !leading-[1.06]">{opening}</p>
          {!SAMPLE ? null : store.mondayReply ? <p className="mt-5 font-semibold" role="status">{store.mondayReply === "yes" ? "You agreed. It’s in this week’s plan." : `You said: “${store.mondayReply}” She’s remembering that.`} <button className="min-h-11 underline underline-offset-4" onClick={() => { store.set({ mondayReply: null }); setArguing(false); }}>Change your answer</button></p> : arguing ? (
            <form className="mt-5 flex max-w-xl gap-2" onSubmit={(event) => { event.preventDefault(); if (reply.trim()) store.set({ mondayReply: reply.trim() }); }}><input autoFocus className="field" aria-label="Why you disagree" placeholder="People like the hello" value={reply} onChange={(event) => setReply(event.target.value)} /><button className="btn btn-ink shrink-0 whitespace-nowrap" disabled={!reply.trim()}>Tell her</button></form>
          ) : <div className="mt-5 flex flex-wrap gap-3"><button className="btn btn-ink" onClick={() => store.set({ mondayReply: "yes" })}>Sounds right</button><button className="btn btn-line" onClick={() => setArguing(true)}>I don’t agree</button></div>}
        </div>
        <Figures ids={["nadia"]} bleed={220} label="Nadia, a blue tape measure" className="h-[15rem] md:h-[23rem]" />
      </section>

      <section className="px-4 py-12 sm:px-8" aria-labelledby="where">
        <h2 id="where" className="title text-4xl sm:text-5xl">Where they left</h2>
        {failed ? <div role="alert" className="mt-5"><p className="text-lg">Last week’s numbers didn’t load.</p><button className="btn btn-ink mt-3" onClick={load}>Load them again</button></div> : !results ? <p role="status" className="mt-5 text-lg text-soft">Getting last week’s numbers</p> : results.length === 0 ? <p className="mt-5 max-w-md text-lg">Nothing yet. Numbers usually settle two days after a post goes up.</p> : result && (
          <>
            <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Which post">{results.map((item, index) => <button key={item.pieceId} aria-pressed={index === chosen} onClick={() => setChosen(index)} className={`btn ${index === chosen ? "btn-ink" : "bg-fog hover:bg-line"}`}>{item.title}</button>)}</div>
            <div className="mt-8 grid gap-10 lg:grid-cols-[1.7fr_1fr]">
              <Retention key={result.pieceId} result={result} />
              <div className="grid content-start gap-7">
                <div><p className="text-soft">{account && `${PLATFORM[account.platform].name}, ${account.handle}`}</p><p className="title mt-1 text-3xl">{result.drop.lesson}</p></div>
                <div className="flex gap-3"><Face id="sam" size={48} /><p className="text-lg"><strong>Sam guessed {result.samGuess.toFixed(1)} seconds.</strong> People really left around {result.drop.at.toFixed(1)}, on “{result.drop.said}”. He’ll be {result.samGuess > result.drop.at ? "less" : "more"} patient next time.</p></div>
              </div>
            </div>
          </>
        )}
      </section>

      {SAMPLE && <section className="grid gap-8 bg-[#cfe8ff] px-4 py-12 sm:px-8 lg:grid-cols-2" aria-labelledby="missing">
        <div><h2 id="missing" className="title text-4xl">LinkedIn doesn’t share this</h2><p className="mt-3 max-w-lg text-lg">Open the post’s statistics, take a screenshot, and give it to Priya. She reads the numbers off it and forgets the picture.</p></div>
        <div className="self-center">
          <label className="btn btn-ink min-h-13 cursor-pointer text-lg focus-within:outline-3 focus-within:outline-offset-3">{shot ? "Choose another screenshot" : "Add a screenshot"}<input type="file" accept="image/*" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) setShot({ name: file.name, url: URL.createObjectURL(file) }); }} /></label>
          {shot && <div className="mt-4 flex items-center gap-4 rounded-[20px] bg-paper p-4" role="status"><img src={shot.url} alt="Your screenshot" className="size-24 rounded-xl object-cover" /><p>This preview can’t read your own numbers yet. The picture stays in this browser.</p></div>}
        </div>
      </section>}

      {!SAMPLE && testing.length > 0 && <section className="px-4 py-12 sm:px-8" aria-labelledby="testing"><h2 id="testing" className="title text-4xl">What we’re testing</h2><ul className="mt-4 grid max-w-3xl gap-4">{testing.map((item) => <li key={item.id} className="flex gap-4"><Face id={PLATFORM[item.platform].expert} size={48} /><div><p className="text-xl font-semibold">{item.text}</p><p className="text-soft">{PLATFORM[item.platform].name}, {item.evidence}</p></div></li>)}</ul></section>}
      {SAMPLE && <section className="px-4 py-12 sm:px-8" aria-labelledby="test"><h2 id="test" className="title text-4xl">What we’re testing this week</h2><div className="mt-4 flex max-w-3xl gap-4"><Face id="nadia" size={56} /><div><p className="text-xl font-semibold">Do slides people can save beat a second video on Tuesday?</p><p className="mt-1 text-lg">One week won’t settle it. If it happens three times, it goes in your Instagram memory.</p><Link href="/week?post=tue" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">See Tuesday’s slides</Link></div></div></section>}
    </>
  );
}
