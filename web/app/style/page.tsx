"use client";

import { type FormEvent, useState } from "react";
import { Figures } from "@/components/figures";
import { Shell } from "@/components/shell";
import { YourMind } from "@/components/mind";
import { Portrait } from "@/components/portrait";
import { Face } from "@/components/ui";
import { SAMPLE, why } from "@/lib/api";
import { scopeName } from "@/lib/corrections";
import { type Reading, useStore } from "@/lib/store";
import { PLATFORM } from "@/lib/team";
import type { Platform, Rule, RuleCheck } from "@/lib/types";

export default function StylePage() {
  return <Shell><Style /></Shell>;
}

function Style() {
  const store = useStore();
  const [said, setSaid] = useState("");
  const [reading, setReading] = useState<Reading | null>(null);
  const [check, setCheck] = useState<RuleCheck | null>(null);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [unclear, setUnclear] = useState(false);
  const clashing = [...new Set(check?.clashes.map((clash) => clash.platform))];
  const during = async (what: string, work: () => Promise<void>) => { setBusy(what); setProblem(""); try { await work(); } catch (error) { setProblem(why(error, "That didn’t reach the server. Try again in a moment.")); } setBusy(""); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void during("Reading that, then trying it on everything you approved.", async () => {
      const found = await store.read(said.trim());
      setUnclear(!found); setCheck(found ? await store.tryRule(found.change, "everywhere") : null); setReading(found);
    });
  };
  const add = (reach: Rule["scope"]) => during("Telling everyone, and changing the posts still waiting.", async () => { await store.makeRule(reading!, reach, said); setReading(null); setSaid(""); });
  return (
    <>
      <section className="on-dark grid items-end overflow-hidden bg-vera text-paper md:grid-cols-[1.4fr_1fr]">
        <div className="self-center px-4 py-10 sm:px-8"><h1 className="poster text-[clamp(3.2rem,8vw,7.5rem)]">House<br />style</h1><p className="mt-4 max-w-md text-xl">Everything you’ve told us, in your words. The whole team reads this before writing a line.</p></div>
        <Figures ids={["odette"]} bleed={220} label="Odette, a spool of pink thread" className="h-[16rem] md:h-[24rem]" />
      </section>
      <YourMind rules={store.rules.length} />
      <div className="grid gap-14 px-4 py-12 sm:px-8 lg:grid-cols-[1.5fr_1fr]">
        <section aria-labelledby="rules">
          <h2 id="rules" className="title text-4xl">{store.rules.length ? `${store.rules.length} ${store.rules.length === 1 ? "rule" : "rules"}` : "No rules yet"}</h2>
          {store.rules.length === 0 && <p className="mt-3 max-w-md text-lg">Correct a post, or write the first one here. We’d rather learn slowly than guess.</p>}
          {store.rules.length > 0 && <ul className="mt-4 divide-y-2 divide-ink/15 border-y-2 border-ink/15">
            {store.rules.map((rule) => (
              <li key={rule.id} className="py-6"><p className="title text-[clamp(1.6rem,2.7vw,2.4rem)] !leading-[1.08]">{rule.text}</p><div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1"><p><strong>{scopeName(rule.scope).length > 40 ? `Everywhere except ${(Object.keys(PLATFORM) as Platform[]).filter((platform) => rule.scope !== "everywhere" && !rule.scope.includes(platform)).map((platform) => PLATFORM[platform].name).join(" and ")}` : scopeName(rule.scope)}.</strong> <span className="text-soft">{rule.from} Used {rule.uses} {rule.uses === 1 ? "time" : "times"}.</span></p><button onClick={() => store.removeRule(rule.id)} className="min-h-11 font-semibold underline underline-offset-4">Forget this rule</button></div></li>
            ))}
          </ul>}
        </section>
        <section aria-labelledby="add" className="self-start lg:sticky lg:top-6">
          <h2 id="add" className="title text-3xl">Tell us something new</h2>
          <form onSubmit={submit} className="mt-3 flex gap-2"><input className="field" aria-label="New rule" placeholder="Never say “hack”" value={said} onChange={(event) => { setSaid(event.target.value); setReading(null); setUnclear(false); setProblem(""); }} /><button className="btn btn-ink shrink-0 whitespace-nowrap" disabled={!said.trim() || Boolean(busy)}>Try it</button></form>
          {busy && <p role="status" className="mt-4 flex items-center gap-3 rounded-[20px] bg-fog p-4"><Face id="odette" size={40} className="animate-pulse" /><span>{busy}</span></p>}
          {problem && <p role="alert" className="mt-4 rounded-[20px] bg-[#ffd5cf] p-4 font-semibold">{problem}</p>}
          {unclear && <p role="status" className="mt-4 flex gap-3 rounded-[20px] bg-fog p-4"><Face id="odette" size={40} /><span>I don’t know how to check that one yet. Try naming a word to avoid, how to open, or how many hashtags.</span></p>}
          {reading && check && !busy && (
            <div className="rise on-dark mt-4 rounded-[20px] bg-vera p-5 text-paper">
              <p className="title text-2xl">{reading.rule}</p>
              <p className="mt-2 text-lg">{check.fits + check.clashes.length === 0 ? "You haven’t approved anything yet to try it on." : `Tried on ${check.fits + check.clashes.length} posts you approved. ${check.clashes.length ? `${check.clashes.length} would break it.` : "They all fit."}`}</p>
              <ul className="mt-3 grid gap-2">{check.clashes.slice(0, 3).map((clash) => <li key={clash.pieceTitle} className="rounded-2xl bg-paper p-4 text-ink"><span className="text-sm text-soft">{PLATFORM[clash.platform].name}, {clash.pieceTitle}</span><br />“{clash.line.slice(0, 120)}{clash.line.length > 120 && "…"}”</li>)}</ul>
              <div className="mt-4 flex flex-wrap gap-2">{clashing.length > 0 && clashing.length < 5 && <button className="btn btn-ink" onClick={() => add((Object.keys(PLATFORM) as Platform[]).filter((platform) => !clashing.includes(platform)))}>Everywhere except {clashing.map((platform) => PLATFORM[platform].name).join(" and ")}</button>}<button className="btn btn-ink" onClick={() => add("everywhere")}>{clashing.length ? "Use it anyway" : "Add to House Style"}</button></div>
            </div>
          )}
        </section>
      </div>
      <section className="bg-[#ffd3ea] px-4 py-12 sm:px-8" aria-labelledby="portrait"><h2 id="portrait" className="title text-4xl">How you sound</h2><p className="mt-2 max-w-xl text-lg">{SAMPLE ? "What we noticed in 31 videos." : "What we noticed while listening to you."} Cross out anything that’s wrong.</p><div className="mt-6"><Portrait /></div></section>
    </>
  );
}
