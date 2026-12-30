"use client";

import { type KeyboardEvent, type PointerEvent, useMemo, useState } from "react";
import type { Result } from "@/lib/types";

const W = 1000, H = 300;
const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Who was still watching, tied to the sentence being said at that moment. */
export function Retention({ result }: { result: Result }) {
  const length = (result.retention.length - 1) / 2;
  const [at, setAt] = useState<number | null>(null);
  const x = (time: number) => (time / length) * W, y = (value: number) => H - value * (H - 14);
  const value = (time: number) => { const index = Math.min(result.retention.length - 1, Math.max(0, time * 2)); const low = Math.floor(index), high = Math.ceil(index); return result.retention[low] + (result.retention[high] - result.retention[low]) * (index - low); };
  const line = result.retention.map((item, index) => `${index ? "L" : "M"}${x(index / 2).toFixed(1)} ${y(item).toFixed(1)}`).join(" ");
  const sentences = useMemo(() => {
    const list: { text: string; start: number; end: number }[] = [];
    let words: typeof result.words = [];
    result.words.forEach((word, index) => { words.push(word); if (/[.?!]$/.test(word.text) || index === result.words.length - 1) { list.push({ text: words.map((item) => item.text).join(" "), start: words[0].start, end: word.end }); words = []; } });
    return list;
  }, [result]);
  const now = at === null ? null : sentences.findLast((item) => item.start - 0.6 <= at) ?? sentences[0];
  const move = (event: PointerEvent<HTMLDivElement>) => { const box = event.currentTarget.getBoundingClientRect(); setAt(Math.min(length, Math.max(0, ((event.clientX - box.left) / box.width) * length))); };
  const key = (event: KeyboardEvent) => { const step = event.key === "ArrowRight" ? 0.5 : event.key === "ArrowLeft" ? -0.5 : 0; if (step) { event.preventDefault(); setAt(Math.min(length, Math.max(0, (at ?? 0) + step))); } };
  const worst = sentences.reduce((bad, item) => (value(item.start) - value(item.end) > value(bad.start) - value(bad.end) ? item : bad), sentences[0]);
  return (
    <div>
      <div className="flex">
        <div className="relative w-12 shrink-0 text-sm text-soft" aria-hidden="true">{[1, 0.5, 0].map((tick) => <span key={tick} className="absolute -translate-y-1/2 tabular-nums" style={{ top: `${(y(tick) / H) * 100}%` }}>{percent(tick)}</span>)}</div>
        <div className="relative h-[15rem] flex-1 touch-pan-y sm:h-[19rem]" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onFocus={() => setAt((old) => old ?? result.drop.at)} onBlur={() => setAt(null)} tabIndex={0} role="slider" aria-label={`Share still watching ${result.title}`} aria-valuemin={0} aria-valuemax={length} aria-valuenow={at ?? 0} aria-valuetext={at === null ? "Use the arrow keys to move through the video" : `${at.toFixed(1)} seconds, ${percent(value(at))} still watching`}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
            {[1, 0.5, 0].map((tick) => <line key={tick} x1="0" x2={W} y1={y(tick)} y2={y(tick)} stroke="#d9d4c8" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
            <rect x={x(worst.start)} width={x(worst.end) - x(worst.start)} y={0} height={H} fill="#d1281e" fillOpacity=".1" />
            <path d={`${line} L${W} ${H} L0 ${H} Z`} fill="#2f5bff" fillOpacity=".1" /><path d={line} fill="none" stroke="#2f5bff" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {at !== null && <line x1={x(at)} x2={x(at)} y1="0" y2={H} stroke="#17121c" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
          </svg>
          <span className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#2f5bff] ring-2 ring-paper" style={{ left: `${(result.drop.at / length) * 100}%`, top: `${(y(value(result.drop.at)) / H) * 100}%` }} />
          <span className="absolute bottom-2 flex -translate-x-1/2 flex-col items-center" style={{ left: `${(result.samGuess / length) * 100}%` }}><span className="whitespace-nowrap rounded-full bg-sam px-2.5 py-1 text-sm font-semibold">Sam’s guess, {result.samGuess.toFixed(1)}s</span></span>
          {at !== null && <span className={`pointer-events-none absolute top-2 z-10 w-52 rounded-2xl bg-ink p-3 text-paper ${at > length / 2 ? "-translate-x-[calc(100%+10px)]" : "translate-x-[10px]"}`} style={{ left: `${(at / length) * 100}%` }}><strong className="text-xl tabular-nums">{percent(value(at))}</strong> at {at.toFixed(1)}s<span className="mt-1 block text-sm">“{now?.text}”</span></span>}
        </div>
      </div>
      <div className="mt-8 overflow-x-auto">
        <table className="w-full text-left"><thead><tr className="border-b-2 border-ink"><th className="py-2 pr-4 font-bold">What you said</th><th className="whitespace-nowrap py-2 text-right font-bold">Still watching after</th></tr></thead>
          <tbody>{sentences.map((item) => <tr key={item.start} onPointerEnter={() => setAt(item.end)} onPointerLeave={() => setAt(null)} className={`border-b border-line ${item === worst && value(item.start) - value(item.end) > 0.2 ? "bg-[#ffd5cf]" : ""}`}><td className="py-2.5 pl-2 pr-4">{item.text}</td><td className="whitespace-nowrap py-2.5 pr-2 text-right font-semibold tabular-nums">{percent(value(item.end))}</td></tr>)}</tbody></table>
      </div>
    </div>
  );
}
