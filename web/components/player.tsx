"use client";

import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { clock, playableTime, wordKey } from "@/lib/cuts";
import type { Cut } from "@/lib/types";

export type PlayerHandle = { seek: (time: number, play?: boolean) => void; pause: () => void };

/** A finished vertical video as a viewer sees it: hook, word-by-word captions, and struck words skipped. */
export function Player({ ref, src, poster, duration, cuts, hook, struck, skips = [], lostAt, onTime, className = "", label }: {
  ref?: Ref<PlayerHandle>; src: string; poster: string; duration: number; cuts: Cut[]; hook?: string; struck?: ReadonlySet<string>;
  skips?: { start: number; end: number }[]; lostAt?: number | null; onTime?: (time: number) => void; className?: string; label: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [broken, setBroken] = useState(false);

  const move = useCallback((at: number) => { setTime(at); onTime?.(at); }, [onTime]);
  const seek = useCallback((at: number, play = false) => {
    const node = video.current;
    if (!node) return;
    node.currentTime = Math.min(at, duration - 0.05);
    move(at);
    if (play) void node.play().catch(() => {});
  }, [duration, move]);
  useImperativeHandle(ref, () => ({ seek, pause: () => video.current?.pause() }), [seek]);
  useEffect(() => { setTime(0); setPlaying(false); setBroken(false); }, [src]);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const node = video.current;
      if (!node) return;
      const at = playableTime(node.currentTime, skips);
      if (at >= duration - 0.06 && at !== node.currentTime) { node.pause(); node.currentTime = playableTime(0, skips); move(0); return; }
      if (at !== node.currentTime) node.currentTime = at;
      move(at);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, skips, duration, move]);

  // Captions come in short groups, broken at sentence ends, the way people read them on a phone.
  const groups = useMemo(() => {
    const list: { text: string; start: number; end: number }[][] = [];
    cuts.forEach((cut, c) => {
      let group: { text: string; start: number; end: number }[] = [];
      cut.words.forEach((word, w) => {
        if (struck?.has(wordKey(c, w))) return;
        group.push(word);
        if (group.length === 4 || /[.,?!]$/.test(word.text)) { list.push(group); group = []; }
      });
      if (group.length) list.push(group);
    });
    return list;
  }, [cuts, struck]);
  const group = time > 0.02 ? groups.findLast((words) => words[0].start - 0.08 <= time && words.at(-1)!.end + 0.5 >= time) : undefined;
  const toggle = () => { const node = video.current; if (!node) return; if (node.paused) { if (time >= duration - 0.1) node.currentTime = 0; void node.play().catch(() => {}); } else node.pause(); };

  return (
    <div className={`on-dark relative isolate overflow-hidden rounded-[20px] bg-ink text-paper [container-type:inline-size] ${className}`}>
      {broken ? (
        <div className="grid size-full place-items-center p-6 text-center"><p>The video didn’t load.<br /><button className="mt-3 min-h-11 font-bold underline" onClick={() => { setBroken(false); }}>Try again</button></p></div>
      ) : (
        <video ref={video} src={src} poster={poster} preload="metadata" playsInline muted={muted} aria-label={label} className="absolute inset-0 size-full cursor-pointer object-cover" onClick={toggle} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => setBroken(true)} />
      )}
      {hook && time < 2.2 && !broken && <p className="pointer-events-none absolute inset-x-[8%] top-[11%] text-balance text-center font-display text-[10.5cqw] font-black uppercase leading-[0.92] [font-variation-settings:'wdth'_82] [text-shadow:0_2px_18px_rgb(0_0_0/0.45)]">{hook}</p>}
      {group && (
        <p className="pointer-events-none absolute inset-x-[7%] bottom-[24%] text-center text-[7.6cqw] font-extrabold leading-tight" aria-hidden="true">
          {group.map((word) => <span key={word.start} className={`mx-[0.12em] inline-block [text-shadow:0_2px_10px_rgb(0_0_0/0.7)] ${time >= word.start - 0.03 && time <= word.end + 0.06 ? "text-sam" : ""}`}>{word.text}</span>)}
        </p>
      )}
      {!playing && !broken && <button onClick={toggle} aria-label={`Play ${label}`} className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-paper text-ink transition-transform hover:scale-105"><Play fill="currentColor" className="ml-1" /></button>}
      {!broken && (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-ink/55 px-2">
          <button onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="grid size-11 shrink-0 place-items-center">{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
          <div className="relative h-11 flex-1">
            <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-paper/35">
              <div className="absolute inset-y-0 left-0 bg-paper" style={{ width: `${(time / duration) * 100}%` }} />
              {skips.map((skip) => <div key={skip.start} className="absolute inset-y-0 bg-idris" style={{ left: `${(skip.start / duration) * 100}%`, width: `${((skip.end - skip.start) / duration) * 100}%` }} />)}
            </div>
            {lostAt != null && <span className="absolute top-1/2 h-5 w-1.5 -translate-y-1/2 rounded-full bg-sam" style={{ left: `${(lostAt / duration) * 100}%` }} title={`Sam got lost at ${clock(lostAt)}`} />}
            <input type="range" min={0} max={duration} step={0.05} value={Math.min(time, duration)} onChange={(event) => seek(Number(event.target.value))} aria-label="Position in the video" aria-valuetext={clock(time)} className="absolute inset-0 w-full cursor-pointer opacity-0 focus-visible:opacity-100" />
          </div>
          <span className="w-9 text-right text-xs tabular-nums">{clock(time)}</span>
          <button onClick={() => setMuted(!muted)} aria-label={muted ? "Turn sound on" : "Turn sound off"} className="grid size-11 shrink-0 place-items-center">{muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
        </div>
      )}
    </div>
  );
}
