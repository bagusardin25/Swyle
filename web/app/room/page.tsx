"use client";

import { Lock, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Figures } from "@/components/figures";
import { Shell } from "@/components/shell";
import { SourceDialog } from "@/components/source-dialog";
import { Face } from "@/components/ui";
import { api, follow, type Progress, SAMPLE, why } from "@/lib/api";
import { clock, wait } from "@/lib/cuts";
import { RUN, RUN_LENGTH } from "@/lib/sample";
import { useStore } from "@/lib/store";
import { TEAM, TEAM_ORDER } from "@/lib/team";
import type { Moment, SourceVideo, TeamEvent } from "@/lib/types";

const VERB: Record<TeamEvent["kind"], string> = { found: "found", decided: "decided", "sent-back": "sent it back", fixed: "fixed it", asked: "asked you", done: "is happy" };
const FIRST: TeamEvent = SAMPLE ? RUN[0] : { at: 0, by: "mara", kind: "decided", text: "Listening to all of it first. Nobody cuts until I’m done." };

/** Every moment in the order it happens, with an arc from each moment to the one it depends on. */
function StoryMap({ moments, found, active, open }: { moments: Moment[]; found: Set<string>; active?: string; open: (id: string) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const column = (id: string) => moments.findIndex((moment) => moment.id === id);
  const arcs = moments.flatMap((moment) => moment.needs.map((need) => ({ from: column(need), to: column(moment.id), id: moment.id, need }))).filter((arc) => arc.from >= 0 && found.has(arc.id) && found.has(arc.need));
  useEffect(() => { const box = scroller.current; const node = active ? box?.querySelector<HTMLElement>(`[data-moment="${active}"]`) : null; if (box && node) box.scrollTo({ left: node.offsetLeft - box.clientWidth / 2 + node.clientWidth / 2, behavior: "smooth" }); }, [active]);
  return (
    <div ref={scroller} className="relative overflow-x-auto pb-2" tabIndex={0} aria-label="Story map of your video">
      <div style={{ minWidth: `${moments.length * 7.35}rem` }}>
        <svg viewBox={`0 0 ${moments.length * 100} 62`} className="block w-full" aria-hidden="true">
          {arcs.map(({ from, to, id }) => { const a = from * 100 + 50, b = to * 100 + 50, lit = id === active; return <g key={`${from}-${to}`}><path d={`M${b} 60 C${b} ${lit ? 0 : 14}, ${a} ${lit ? 0 : 14}, ${a} 60`} fill="none" stroke={lit ? "#d1281e" : "#17121c"} strokeWidth={lit ? 3 : 1.6} pathLength={1} className="[animation:draw_700ms_ease-out_backwards] [stroke-dasharray:1]" /><circle cx={a} cy="58" r="3.4" fill={lit ? "#d1281e" : "#17121c"} /></g>; })}
        </svg>
        <ol className="grid" style={{ gridTemplateColumns: `repeat(${moments.length}, minmax(0, 1fr))` }}>
          {moments.map((moment) => {
            const here = found.has(moment.id), secret = moment.kind === "private";
            return (
              <li key={moment.id} data-moment={moment.id} className="px-1.5">
                <button disabled={!here || secret} onClick={() => open(moment.id)} className={`block w-full text-left transition-opacity duration-500 ${here ? "" : "opacity-25"}`}>
                  <span className={`relative block aspect-[4/3] overflow-hidden rounded-xl bg-line ring-[3px] transition-shadow ${active === moment.id ? "ring-idris" : "ring-transparent"}`}>
                    {here && !secret && moment.still && <img src={moment.still} alt="" className={`size-full object-cover ${moment.used ? "" : "grayscale"}`} />}
                    {here && secret && <span className="grid size-full place-items-center bg-ink text-paper"><Lock /></span>}
                  </span>
                  <span className="mt-2 block text-sm tabular-nums text-soft">{clock(moment.at)}</span>
                  <span className="block font-bold leading-tight">{here ? moment.title : "Still watching"}</span>
                  {here && <span className="mt-1 block text-sm">{secret ? (moment.freed ? "Yours to use" : "Kept private") : moment.used ? "In your week" : "Cutting room"}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** Shows how far she is while the page would otherwise sit still for minutes. */
function Hearing({ progress, heard }: { progress: Progress | null; heard: boolean }) {
  // Hearing it all isn't the end: she still has to choose. Without its own words that looks like starting over.
  if (heard || (progress?.share ?? 0) >= 1) return <div className="mt-4 flex max-w-2xl items-center gap-4" role="status"><Face id="mara" size={52} className="animate-pulse" /><p className="text-lg"><strong>Every word is written down.</strong> Now she’s marking the moments worth keeping. That takes a minute or two.</p></div>;
  const share = progress?.share ?? 0;
  return (
    <div className="mt-4 max-w-2xl">
      <div className="h-5 overflow-hidden rounded-full border-2 border-ink bg-paper" role="progressbar" aria-label="How much Mara has heard" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
        <div className="h-full transition-[width] duration-700 ease-out" style={{ background: TEAM.mara.color, width: `${Math.max(2, share * 100)}%` }} />
      </div>
      <p className="mt-2 text-lg"><strong className="tabular-nums">{progress ? `${Math.round(share * 100)}% heard` : "Starting"}</strong>{progress?.left != null ? `, ${wait(progress.left)} left on this part.` : ". Mara writes down every word before anyone cuts."}</p>
      <p className="mt-1 text-soft">Next she picks the moments worth keeping, and they show up here.</p>
    </div>
  );
}

/** Several of them can talk within the same second. This gives each a moment on stage before the newest takes over. */
function usePaced(newest: TeamEvent, hold: number): TeamEvent {
  const [shown, setShown] = useState(newest);
  const since = useRef(0);
  useEffect(() => {
    if (shown === newest) return;
    const timer = setTimeout(() => { since.current = performance.now(); setShown(newest); }, Math.max(0, hold - (performance.now() - since.current)));
    return () => clearTimeout(timer);
  }, [shown, newest, hold]);
  return shown;
}

export default function RoomPage() {
  return <Shell><RoomDoor /></Shell>;
}

function RoomDoor() {
  const { video } = useStore();
  if (!video) return <div className="grid flex-1 place-items-center p-10 text-center"><div><Face id="mara" size={96} className="mx-auto" /><h1 className="title mt-5 text-4xl">Nobody’s in yet</h1><p className="mt-2 text-lg">They come in when there’s something to watch.</p><Link href="/studio" className="btn btn-ink mt-5">Give them a video</Link></div></div>;
  return <Room key={video.id} video={video} />;
}

function Room({ video }: { video: SourceVideo }) {
  const { run, runAt, moments, pieces, answered, set, allow, refresh, say } = useStore();
  const [t, setT] = useState(run === "done" ? RUN_LENGTH : runAt);
  const [heard, setHeard] = useState<TeamEvent[]>([]);
  const [source, setSource] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [waking, setWaking] = useState(false);
  const time = useRef(t);
  time.current = t;
  const events = useMemo(() => (SAMPLE ? RUN.filter((event) => event.at <= t) : heard), [t, heard]);
  const last = usePaced(events.at(-1) ?? FIRST, SAMPLE ? 0 : 2200);
  const question = events.find((event) => event.kind === "asked" && event.momentId && !answered.includes(event.momentId));
  // In the sample the team waits here for the one answer it needs. A real week keeps going without it.
  const waiting = SAMPLE && Boolean(question) && t >= 25;

  useEffect(() => {
    if (!SAMPLE || run !== "running" || waiting) return;
    const stop = follow(video.id, time.current, { event: () => {}, time: setT, failed: () => set({ run: "failed", runAt: time.current }), done: () => set({ run: "done" }) });
    return () => { stop(); set({ runAt: time.current }); };
  }, [run, waiting, set, video.id]);
  useEffect(() => {
    if (SAMPLE) return;
    // Everything said so far comes first, so opening this page late, or twice, misses nothing.
    const seen = new Set<string>();
    return follow(video.id, 0, {
      event: (event) => { const key = `${event.at}|${event.by}|${event.text}`; if (!seen.has(key)) { seen.add(key); setHeard((old) => [...old, event]); } },
      time: setT,
      listening: setProgress,
      failed: (problem) => { if (problem) refresh().catch(() => set({ run: "failed" })); else set({ run: "failed" }); },
      done: () => { refresh().catch(() => {}); },
    });
  }, [video.id, waking, refresh, set]);
  // The map fills in when Mara has finished watching, and again when Idris has chosen.
  const stage = events.findLast((event) => event.by === "idris")?.at ?? 0, mapped = events.some((event) => event.momentId);
  useEffect(() => { if (!SAMPLE && mapped) refresh().catch(() => {}); }, [mapped, stage, refresh]);
  useEffect(() => {
    // Shows the interrupted state without breaking anything: /room?state=failed
    if (SAMPLE && new URLSearchParams(window.location.search).get("state") === "failed") { setT(12); set({ run: "failed", runAt: 12, answered: ["studio"] }); }
  }, [set]);

  const found = useMemo(() => new Set(SAMPLE ? events.filter((event) => event.kind === "found" || event.kind === "asked").map((event) => event.momentId!) : moments.map((moment) => moment.id)), [events, moments]);
  const speaker = TEAM[run === "failed" ? "idris" : last.by];
  const line = run === "failed" ? (video.problem ?? "The connection dropped. Everything up to here is saved.") : waiting ? "One answer from you and we're done." : last.text;
  const replay = () => { setT(0); set({ run: "running", runAt: 0 }); };
  const carryOn = async () => {
    if (SAMPLE) { set({ run: "running" }); return; }
    try { await api.resume(video.id); await refresh(); setWaking((old) => !old); } catch (error) { say(why(error, "That didn’t reach the server. Try again in a moment.")); }
  };

  return (
    <>
      <section style={{ background: speaker.stage, color: speaker.onStage }} className="grid items-end overflow-hidden transition-[background-color] duration-300 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <Figures ids={TEAM_ORDER} active={speaker.id} bleed={220} label={`${speaker.name}, ${speaker.role}`} className="h-[15rem] md:h-[23rem]" cue={`${speaker.id}-${last.at}`} feel={run === "failed" || last.kind === "sent-back" || last.kind === "asked" ? "puzzled" : undefined} />
        <div className="self-center px-5 pb-8 sm:px-8 md:py-10 md:pl-0" aria-live="polite">
          <p className="text-lg font-bold">{speaker.name}, {speaker.role.toLowerCase()}</p>
          <p key={line} className={`rise title mt-2 max-w-[22ch] ${line.length > 90 ? "text-[clamp(1.6rem,3vw,2.75rem)]" : "text-[clamp(2rem,4.2vw,4rem)]"}`}>{line}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            {run === "failed" && <button className="btn btn-ink" onClick={carryOn}><RotateCcw size={18} />{SAMPLE ? `Carry on from ${clock(moments.filter((moment) => found.has(moment.id)).at(-1)?.at ?? 0)}` : "Carry on"}</button>}
            {run === "done" && (SAMPLE ? <><Link href="/week?post=thu" className="btn btn-ink">Watch Thursday</Link><button className="btn btn-line" onClick={replay}><RotateCcw size={18} />See how they made it</button></> : <Link href="/week" className="btn btn-ink">Watch your week</Link>)}
            {SAMPLE && run === "running" && !waiting && <button className="btn btn-line" onClick={() => { setT(RUN_LENGTH); set({ run: "done", answered: ["studio"] }); }}>Skip to the finished week</button>}
            {!SAMPLE && run === "running" && <p className="font-semibold">You can close this. They’ll keep going.</p>}
          </div>
        </div>
      </section>

      {question && (
        <section className="rise flex flex-wrap items-center gap-4 border-y-2 border-ink bg-sam px-5 py-5 sm:px-8" aria-label="A question for you">
          <Face id="mara" size={52} /><p className="min-w-[16rem] flex-1 text-lg font-semibold">{question.text}</p>
          <button className="btn btn-ink" onClick={() => (SAMPLE ? allow(question.momentId!, false) : set((old) => ({ answered: [...old.answered, question.momentId!] })))}>Keep it out</button><button className="btn btn-line" onClick={() => allow(question.momentId!, true)}>It’s fine to use</button>
        </section>
      )}

      <section className="px-5 py-9 sm:px-8" aria-labelledby="map">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6"><h1 id="map" className="title text-4xl">{video.title || "Your video"}</h1><p className="text-soft">{video.length > 0 && clock(video.length)}{moments.length > 0 && `, ${found.size} of ${moments.length} moments found`}</p></div>
        {moments.length > 0 ? <div className="mt-2"><StoryMap moments={moments} found={found} active={run === "done" ? undefined : last.momentId} open={setSource} /></div> : run === "running" && <Hearing progress={progress} heard={video.stage !== "received"} />}
      </section>

      {events.length > 0 && <section className="px-5 pb-14 sm:px-8" aria-labelledby="talk">
        <h2 id="talk" className="title text-3xl">What they said to each other</h2>
        <ol className="mt-4 grid gap-x-12 lg:grid-cols-2">
          {events.toReversed().map((event) => (
            <li key={`${event.at}-${event.by}-${event.text}`} className="rise flex gap-3 border-t-2 border-fog py-4"><Face id={event.by} size={44} /><div className="flex-1"><p><strong>{TEAM[event.by].name}</strong> <span className={event.kind === "sent-back" ? "font-semibold text-idris" : "text-soft"}>{VERB[event.kind]}</span></p><p className="text-lg">{event.text}</p>{event.pieceId && run === "done" && pieces.some((piece) => piece.id === event.pieceId) && <Link href={`/week?post=${event.pieceId}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">See the post</Link>}</div></li>
          ))}
        </ol>
      </section>}
      <SourceDialog momentId={source} onClose={() => setSource(null)} />
    </>
  );
}
