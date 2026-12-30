"use client";

import { Check, Play, Undo2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Correction } from "@/components/correction";
import type { PlayerHandle } from "@/components/player";
import { Figures } from "@/components/figures";
import { Shell } from "@/components/shell";
import { SourceDialog } from "@/components/source-dialog";
import { Stage } from "@/components/stage";
import { Basis, Face } from "@/components/ui";
import { clock, keptDuration, skipRanges, wordKey } from "@/lib/cuts";
import { stateOf, useStore } from "@/lib/store";
import { JOB, PLATFORM, TEAM } from "@/lib/team";
import type { Piece, VideoPiece } from "@/lib/types";

const FULL_DAY: Record<string, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };

function Days({ pieces, chosen, choose }: { pieces: Piece[]; chosen: string; choose: (id: string) => void }) {
  const store = useStore();
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { row.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "center" }); }, [chosen]);
  return (
    <div ref={row} className="flex shrink-0 overflow-x-auto border-b-2 border-ink [scrollbar-width:none]" role="group" aria-label="Posts this week">
      {pieces.map((piece) => {
        const mate = TEAM[piece.expert];
        const on = piece.id === chosen;
        const state = stateOf(store, piece.id);
        return (
          <button key={piece.id} aria-current={on} onClick={() => choose(piece.id)} style={{ background: mate.color, color: mate.on }} className={`group relative flex h-[4.75rem] min-w-[6.25rem] flex-col justify-between px-3 py-2 text-left transition-[flex-grow] duration-300 lg:h-[5.5rem] lg:min-w-0 lg:px-4 lg:py-3 ${on ? "grow-[2.6]" : "grow"} basis-0 focus-visible:-outline-offset-4`}>
            <span className={`poster text-2xl lg:text-3xl ${on ? "" : "[font-variation-settings:'wdth'_70]"}`}>{piece.day}</span>
            <span className="flex items-center justify-between gap-2 text-sm font-semibold"><span className="truncate">{PLATFORM[piece.platform].name.replace("YouTube Shorts", "Shorts")}</span>{state !== "waiting" && <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-paper" aria-label="Approved"><Check size={13} strokeWidth={3.5} /></span>}</span>
            {on && <span className="absolute inset-x-0 bottom-0 h-1.5 bg-ink" />}
          </button>
        );
      })}
    </div>
  );
}

function Transcript({ piece, time, seek }: { piece: VideoPiece; time: number; seek: (time: number) => void }) {
  const store = useStore();
  const struck = useMemo(() => new Set(store.strikes[piece.id]), [store.strikes, piece.id]);
  const skips = skipRanges(piece.cuts, struck);
  const left = keptDuration(piece.duration, skips);
  const [cutting, setCutting] = useState(false);
  const flip = (key: string) => { const next = new Set(struck); if (!next.delete(key)) next.add(key); store.strike(piece.id, [...next]); };
  return (
    <section aria-labelledby="words">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="words" className="title text-2xl">The words</h2>
        <div className="flex rounded-full bg-fog p-1" role="group" aria-label="What a click on a word does">
          {[false, true].map((mode) => <button key={String(mode)} aria-pressed={cutting === mode} onClick={() => setCutting(mode)} className={`min-h-10 rounded-full px-4 font-semibold ${cutting === mode ? "bg-ink text-paper" : ""}`}>{mode ? "Cut words" : "Play from"}</button>)}
        </div>
      </div>
      <p className="mt-3 text-xl leading-[1.9]">
        {piece.cuts.map((cut, c) => cut.words.map((word, w) => {
          const key = wordKey(c, w), gone = struck.has(key), now = time > 0.02 && time >= word.start && time < word.end + 0.05;
          return <span key={key}><button aria-pressed={cutting ? gone : undefined} onClick={() => (cutting ? flip(key) : seek(word.start))} className={`rounded-md px-0.5 py-0.5 ${gone ? "text-soft line-through decoration-idris decoration-[3px]" : now ? "bg-sam" : cutting ? "hover:bg-[#ffd5cf]" : "hover:bg-fog"}`}>{word.text}</button>{" "}</span>;
        }))}
      </p>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 text-soft"><span className="tabular-nums">{left < 0.3 ? "Nothing left. Keep at least one word." : `${left.toFixed(1)} seconds`}{struck.size > 0 && left >= 0.3 && `, was ${piece.duration.toFixed(1)}`}</span>{struck.size > 0 && <button className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline underline-offset-4" onClick={() => store.strike(piece.id, [])}><Undo2 size={16} />Put every word back</button>}</p>
    </section>
  );
}

function Finished({ count }: { count: number }) {
  return (
    <div className="rise flex flex-wrap items-center gap-x-6 gap-y-3 bg-vera px-5 py-3 text-paper sm:px-8">
      <Figures ids={["sam", "juno", "kiki"]} label="Sam, Juno and Kiki, very pleased" className="h-32 w-full max-w-[19rem]" spread={3} cue={count} feel="happy" /><p className="poster text-4xl">That’s your week</p><p className="min-w-[14rem] flex-1 text-lg">{count} posts approved. Save them, copy them, or send them from the kit.</p><Link href="/kit" className="btn btn-paper">Open the post kit</Link>
    </div>
  );
}

export default function WeekPage() {
  return <Shell><Week /></Shell>;
}

function Week() {
  const store = useStore();
  const [chosen, setChosen] = useState("mon");
  const [showFirst, setShowFirst] = useState(false);
  const [time, setTime] = useState(0);
  const [source, setSource] = useState<string | null>(null);
  const player = useRef<PlayerHandle>(null);
  const piece = store.pieces.find((item) => item.id === chosen) ?? store.pieces[0];
  useEffect(() => { const wanted = new URLSearchParams(window.location.search).get("post"); if (wanted) setChosen(wanted); }, []);
  const choose = useCallback((id: string) => { setChosen(id); setShowFirst(false); setTime(0); window.history.replaceState(null, "", `?post=${id}`); }, []);
  const struck = useMemo(() => new Set(piece ? store.strikes[piece.id] : []), [store.strikes, piece]);
  if (!piece && (!store.video || store.run === "done")) return <div className="grid flex-1 place-items-center p-10 text-center"><div><h1 className="title text-4xl">{store.video ? "Nothing in this one stood on its own" : "No posts yet"}</h1><Link href="/studio" className="btn btn-ink mt-5">{store.video ? "Try another video" : "Give us a video"}</Link></div></div>;

  if (!piece || store.run !== "done") return <div className="grid flex-1 place-items-center p-10 text-center"><div><Face id="juno" size={96} className="mx-auto" /><h1 className="title mt-5 text-4xl">{store.run === "failed" ? "They got interrupted" : "They’re still cutting"}</h1><p className="mt-2 text-lg">Your posts land here when Sam understands all of them.</p><Link href="/room" className="btn btn-ink mt-5">{store.run === "failed" ? "Pick it up again" : "Look in on them"}</Link></div></div>;

  const mate = TEAM[piece.expert];
  const state = stateOf(store, piece.id);
  const waiting = store.pieces.filter((item) => stateOf(store, item.id) === "waiting");
  const read = showFirst ? piece.reads[0] : piece.reads.at(-1);
  const emptied = piece.kind === "video" && keptDuration(piece.duration, skipRanges(piece.cuts, struck)) < 0.3;
  const tooLong = piece.platform === "x" && piece.kind === "text" && piece.posts.some((post) => post.length > 280);
  const limit = PLATFORM[piece.platform].captionLimit;
  const approve = () => { store.approve(piece.id); const next = waiting.find((item) => item.id !== piece.id); if (next) choose(next.id); };
  const hasFirst = piece.kind === "video" && piece.firstCut;

  return (
    <>
      {waiting.length === 0 && <Finished count={store.pieces.length} />}
      <Days pieces={store.pieces} chosen={piece.id} choose={choose} />
      <div className="grid flex-1 lg:min-h-0 lg:grid-cols-[minmax(0,1.05fr)_minmax(26rem,1fr)]">
        <div style={{ background: mate.stage, color: mate.onStage }} className="flex flex-col items-center justify-center gap-4 px-4 py-6 transition-[background-color] duration-300 sm:px-8 lg:sticky lg:top-0 lg:h-[calc(100dvh-9.6rem)] lg:min-h-[34rem]">
          {hasFirst && (
            <div className="flex rounded-full bg-ink p-1 text-paper" role="group" aria-label="Which cut to watch">
              <button aria-pressed={showFirst} onClick={() => setShowFirst(true)} className={`min-h-11 rounded-full px-5 font-semibold ${showFirst ? "bg-paper text-ink" : ""}`}>First cut</button>
              <button aria-pressed={!showFirst} onClick={() => setShowFirst(false)} className={`min-h-11 rounded-full px-5 font-semibold ${showFirst ? "" : "bg-paper text-ink"}`}>Fixed cut</button>
            </div>
          )}
          <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-y-auto"><Stage piece={piece} struck={struck} showFirst={showFirst} onTime={setTime} onEdit={store.editPiece} playerRef={player} /></div>
        </div>

        <div className="flex flex-col">
          <div className="grid flex-1 content-start gap-9 px-4 py-7 sm:px-8">
            <header>
              <h1 className="title text-[clamp(2.1rem,3.6vw,3.25rem)]">{piece.title}</h1>
              <p className="mt-2 text-lg">{FULL_DAY[piece.day] ? `${FULL_DAY[piece.day]} ${piece.time}` : piece.time}, {PLATFORM[piece.platform].name}. <strong>{JOB[piece.job].name}.</strong></p>
            </header>

            {read && <section aria-labelledby="sam" className="rounded-[20px] bg-pink p-5">
              <div className="flex items-center gap-3"><Face id="sam" size={52} awake={read.verdict === "clear"} /><h2 id="sam" className="title text-2xl">{read.verdict === "lost" ? (read.lostAt != null ? `Sam got lost at ${read.lostAt.toFixed(1)} seconds` : "Sam got lost") : piece.reads.length > 1 ? "Now Sam gets it" : "Sam got it first time"}</h2></div>
              <p className="mt-3 text-xl font-semibold">“{read.heard}”</p>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1"><dt>Promised</dt><dd className="font-semibold">{read.promise}</dd><dt>Then</dt><dd className="font-semibold">{read.next}</dd></dl>
              {piece.reads[0].fix && <div className="mt-4 flex items-start gap-3 border-t-2 border-ink/20 pt-4"><Face id={piece.reads[0].fix.by} size={36} /><p><strong>{TEAM[piece.reads[0].fix.by].name} fixed it.</strong> {piece.reads[0].fix.what}</p></div>}
            </section>}

            {piece.kind === "video" && !showFirst && <Transcript piece={piece} time={time} seek={(at) => player.current?.seek(at, true)} />}

            {(piece.caption || piece.kind !== "text") && (
              <section aria-labelledby="caption">
                <div className="flex items-baseline justify-between"><h2 id="caption" className="title text-2xl">{piece.platform === "shorts" ? "Title" : "Caption"}</h2><span className={`text-sm tabular-nums ${piece.caption.length > limit ? "font-bold text-idris" : "text-soft"}`}>{piece.caption.length} of {limit}</span></div>
                <textarea aria-labelledby="caption" rows={2} value={piece.caption} onChange={(event) => store.editPiece({ ...piece, caption: event.target.value })} className="field mt-3 resize-none text-lg [field-sizing:content]" />
                {piece.hashtags.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{piece.hashtags.map((tag) => <li key={tag}><button onClick={() => store.editPiece({ ...piece, hashtags: piece.hashtags.filter((item) => item !== tag) })} aria-label={`Remove ${tag}`} className="min-h-11 rounded-full bg-fog px-4 hover:bg-[#ffd5cf] hover:line-through">{tag}</button></li>)}</ul>}
                {piece.audio && <p className="mt-3 text-soft">Sound: {piece.audio}</p>}
              </section>
            )}

            <Correction key={piece.id} piece={piece} />

            <section aria-labelledby="why">
              <h2 id="why" className="title text-2xl">Why this?</h2>
              <ul className="mt-2 divide-y-2 divide-fog">
                {piece.reasons.map((reason) => (
                  <li key={reason.text} className="flex gap-3 py-4"><Face id={reason.by} size={40} />
                    <div className="flex-1"><p>{reason.text}</p><div className="mt-1 flex flex-wrap items-center gap-x-4"><Basis status={reason.status} />{reason.momentId && <button onClick={() => { player.current?.pause(); setSource(reason.momentId!); }} className="inline-flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-4"><Play size={14} fill="currentColor" />Play that moment</button>}</div></div>
                  </li>
                ))}
              </ul>
              <Link href="/cuts" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">What we left out</Link>
            </section>
          </div>

          <div className="sticky bottom-[4.25rem] z-10 flex items-center gap-3 border-t-2 border-ink bg-paper px-4 py-3 sm:px-8 lg:bottom-0">
            {state === "waiting" ? (
              <><button className="btn btn-ink min-h-13 flex-1 text-lg" onClick={approve} disabled={emptied || tooLong || piece.caption.length > limit}>Approve {FULL_DAY[piece.day] ?? piece.title.toLowerCase()}</button><span className="text-soft">{waiting.length} left</span></>
            ) : (
              <><span className="flex flex-1 items-center gap-2 text-lg font-bold text-vera"><Check strokeWidth={3} />Approved</span><button className="btn btn-line" onClick={() => store.unapprove(piece.id)}>Take it back</button></>
            )}
          </div>
        </div>
      </div>
      <SourceDialog momentId={source} onClose={() => setSource(null)} />
    </>
  );
}
