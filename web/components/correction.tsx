"use client";

import { type FormEvent, useState } from "react";
import { why } from "@/lib/api";
import { type Reading, useStore } from "@/lib/store";
import { PLATFORM, TEAM } from "@/lib/team";
import type { Piece, Platform, Rule, RuleCheck } from "@/lib/types";
import { Face } from "./ui";

/** Say it once: a correction, shown as a before and after, then asked how far it should reach. */
export function Correction({ piece }: { piece: Piece }) {
  const store = useStore();
  const [said, setSaid] = useState("");
  const [reading, setReading] = useState<Reading | null>(null);
  const [scope, setScope] = useState<Rule["scope"] | null>(null);
  const [check, setCheck] = useState<RuleCheck | null>(null);
  const [kept, setKept] = useState(false);
  /** What everyone is waiting for right now, in words. */
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");

  const preview = reading?.preview?.changes ?? [];
  const clashing = [...new Set(check?.clashes.map((clash) => clash.platform))];
  const during = async (what: string, work: () => Promise<void>) => { setBusy(what); setProblem(""); try { await work(); } catch (error) { setProblem(why(error, "That didn’t reach the server. Try again in a moment.")); } setBusy(""); };

  const ideas = piece.kind === "video" ? ["Never say “free”", "Too many hashtags", "Make it shorter"] : ["Don't start with a question", "Never say “free”", "Make it shorter"];
  const start = (text: string) => during(`Odette is reading that. If it needs new words, ${TEAM[piece.expert].name} writes them first.`, async () => {
    setSaid(text); setKept(false); setScope(null); setCheck(null); setReading(null);
    if (!text.trim()) return;
    const found = await store.read(text.trim(), piece);
    setReading(found);
    if (!found) { store.set((old) => ({ notes: [...old.notes, { pieceId: piece.id, text: text.trim() }] })); setKept(true); }
  });
  const submit = (event: FormEvent) => { event.preventDefault(); if (said.trim() && !busy) void start(said); };
  const finish = () => { setSaid(""); setReading(null); setScope(null); setCheck(null); setProblem(""); };
  const reach = (wanted: Rule["scope"]) => during("Trying it on everything you approved before.", async () => { setCheck(await store.tryRule(reading!.change, wanted, piece.id)); setScope(wanted); });
  const accept = (wanted: Rule["scope"]) => during("Telling everyone, and changing the posts still waiting.", async () => { await store.makeRule(reading!, wanted, said, piece.id); finish(); });
  const except = (): Platform[] => (Object.keys(PLATFORM) as Platform[]).filter((platform) => !clashing.includes(platform));

  return (
    <section aria-labelledby="say-it">
      <h2 id="say-it" className="title text-2xl">Not quite you? Say it.</h2>
      <form onSubmit={submit} className="mt-3 flex gap-2">
        <input className="field" value={said} onChange={(event) => setSaid(event.target.value)} placeholder="Don't start with a question" aria-label="What should change" />
        <button className="btn btn-ink shrink-0 whitespace-nowrap" disabled={!said.trim() || Boolean(busy)}>Change it</button>
      </form>
      {!reading && !busy && <div className="mt-3 flex flex-wrap gap-2">{ideas.map((idea) => <button key={idea} onClick={() => start(idea)} className="min-h-11 rounded-full bg-fog px-4 text-left hover:bg-line">{idea}</button>)}</div>}
      {busy && <p role="status" className="mt-3 flex items-center gap-3 rounded-2xl bg-fog p-4"><Face id="odette" size={36} className="animate-pulse" /><span>{busy}</span></p>}
      {problem && <p role="alert" className="mt-3 rounded-2xl bg-[#ffd5cf] p-4 font-semibold">{problem}</p>}
      {kept && !reading && <p role="status" className="mt-3 flex items-start gap-3 rounded-2xl bg-fog p-4"><Face id="odette" size={36} /><span>Kept word for word. The sample can’t rewrite from this one, so edit the text or the words below.</span></p>}
      {reading && !busy && (
        <div className="rise mt-4 on-dark rounded-[20px] bg-vera p-5 text-paper">
          {!scope ? (
            <>
              {preview.length ? preview.map((item) => (
                <div key={item.where} className="mb-4"><p className="text-sm font-semibold">{item.where}</p><p className="mt-1 whitespace-pre-line line-through decoration-2 opacity-75">{item.before.slice(0, 220)}{item.before.length > 220 && "…"}</p><p className="mt-1 whitespace-pre-line font-semibold">{item.after.slice(0, 220) || "Nothing left. The line goes."}{item.after.length > 220 && "…"}</p></div>
              )) : <p className="mb-4 font-semibold">This post already does that. Keep it as a rule?</p>}
              <div className="flex items-center gap-3"><Face id="odette" size={44} /><p className="title text-xl">{reading.rule} How far should it go?</p></div>
              <div className="mt-4 flex flex-wrap gap-2">
                {preview.length > 0 && <button className="btn btn-ink" onClick={() => { store.applyTo(piece.id, reading.preview!); finish(); }}>Just this post</button>}
                <button className="btn btn-ink" onClick={() => reach([piece.platform])}>Only {PLATFORM[piece.platform].name}</button>
                <button className="btn btn-ink" onClick={() => reach("everywhere")}>Always</button>
                <button className="btn" onClick={finish}>Cancel</button>
              </div>
            </>
          ) : check && (
            <>
              <div className="flex items-start gap-3"><Face id="odette" size={44} /><p className="title text-xl">{check.clashes.length ? `You approved ${check.clashes.length === 1 ? "a post" : `${check.clashes.length} posts`} that ${check.clashes.length === 1 ? "breaks" : "break"} this.` : check.fits ? `It fits all ${check.fits} posts you approved before.` : "Nothing you approved before goes against it."}</p></div>
              {check.clashes.length > 0 && <ul className="mt-3 grid gap-2">{check.clashes.slice(0, 3).map((clash) => <li key={clash.pieceTitle} className="rounded-2xl bg-paper p-4 text-ink"><span className="text-sm text-soft">{PLATFORM[clash.platform].name}, {clash.pieceTitle}</span><br />“{clash.line.length > 130 ? `${clash.line.slice(0, 130)}…` : clash.line}”</li>)}</ul>}
              <div className="mt-4 flex flex-wrap gap-2">
                {scope === "everywhere" && clashing.length > 0 && clashing.length < 5 && <button className="btn btn-ink" onClick={() => accept(except())}>Everywhere except {clashing.map((platform) => PLATFORM[platform].name).join(" and ")}</button>}
                <button className="btn btn-ink" onClick={() => accept(scope)}>{check.clashes.length ? "Use it anyway" : "Add to House Style"}</button>
                <button className="btn" onClick={() => setScope(null)}>Back</button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
