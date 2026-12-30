"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { type Ref, useEffect, useMemo, useRef, useState } from "react";
import { skipRanges } from "@/lib/cuts";
import { PLATFORM } from "@/lib/team";
import type { Piece, SlidesPiece, TextPiece } from "@/lib/types";
import { Player, type PlayerHandle } from "./player";

function Slides({ piece }: { piece: SlidesPiece }) {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const go = (index: number) => track.current?.scrollTo({ left: index * track.current.clientWidth, behavior: "smooth" });
  return (
    <div className="w-full max-w-[25rem]">
      <div ref={track} tabIndex={0} aria-label={`${piece.title}, ${piece.slides.length} slides`} onScroll={(event) => setAt(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))} className="flex aspect-[4/5] snap-x snap-mandatory overflow-x-auto rounded-[20px] [scrollbar-width:none]">
        {piece.slides.map((slide, index) => (
          <section key={index} aria-label={`Slide ${index + 1}`} className="relative size-full shrink-0 snap-center overflow-hidden bg-ink text-paper [container-type:inline-size]">
            {slide.image && <img src={slide.image} alt="" className="absolute inset-0 size-full object-cover object-[50%_60%]" />}
            <div className={`absolute inset-x-0 top-0 p-[7cqw] [text-shadow:0_2px_18px_rgb(0_0_0/0.5)] ${slide.image ? "bg-linear-to-b from-ink/85 via-ink/70 to-transparent pb-[24cqw]" : ""}`}>
              <h3 className="font-display text-[12cqw] font-black uppercase leading-[0.9] [font-variation-settings:'wdth'_80]">{slide.heading}</h3>
              <p className="mt-[3cqw] max-w-[17em] text-[4.8cqw] font-semibold leading-snug">{slide.body}</p>
            </div>
          </section>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between">
        <button className="grid size-11 place-items-center rounded-full bg-paper text-ink disabled:opacity-40" disabled={at === 0} onClick={() => go(at - 1)} aria-label="Previous slide"><ChevronLeft /></button>
        <span className="font-semibold tabular-nums" aria-live="polite">{at + 1} of {piece.slides.length}</span>
        <button className="grid size-11 place-items-center rounded-full bg-paper text-ink disabled:opacity-40" disabled={at === piece.slides.length - 1} onClick={() => go(at + 1)} aria-label="Next slide"><ChevronRight /></button>
      </div>
    </div>
  );
}

const PART: Partial<Record<Piece["platform"], string[]>> = { youtube: ["Title", "Description", "Chapters"] };

function Post({ piece, onEdit }: { piece: TextPiece; onEdit?: (piece: Piece) => void }) {
  return (
    <div className="grid w-full max-w-xl gap-3">
      {piece.posts.map((post, index) => (
        <label key={index} className="block rounded-[20px] bg-paper p-5 text-ink sm:p-6">
          <span className="mb-1 flex justify-between text-sm text-soft"><span>{PART[piece.platform]?.[index] ?? (piece.posts.length > 1 ? `Post ${index + 1} of ${piece.posts.length}` : PLATFORM[piece.platform].name)}</span>{piece.platform === "x" && <span className={`tabular-nums ${post.length > 280 ? "font-bold text-idris" : ""}`}>{post.length} of 280</span>}</span>
          <textarea value={post} readOnly={!onEdit} rows={1} onChange={(event) => onEdit?.({ ...piece, posts: piece.posts.map((item, at) => (at === index ? event.target.value : item)) })} className="block w-full resize-none rounded-md bg-transparent text-lg leading-relaxed [field-sizing:content]" />
        </label>
      ))}
    </div>
  );
}

export function Stage({ piece, struck, showFirst, onTime, onEdit, playerRef }: { piece: Piece; struck: ReadonlySet<string>; showFirst: boolean; onTime?: (time: number) => void; onEdit?: (piece: Piece) => void; playerRef?: Ref<PlayerHandle> }) {
  const skips = useMemo(() => (piece.kind === "video" && !showFirst ? skipRanges(piece.cuts, struck) : []), [piece, struck, showFirst]);
  useEffect(() => { onTime?.(0); }, [piece.id, showFirst, onTime]);
  if (piece.kind === "slides") return <Slides piece={piece} />;
  if (piece.kind === "text") return <Post piece={piece} onEdit={onEdit} />;
  const first = showFirst ? piece.firstCut : undefined;
  return (
    <Player ref={playerRef} key={`${piece.id}-${showFirst}`} src={first?.src ?? piece.src} poster={first ? first.poster ?? `/media/${piece.id}-v1.jpg` : piece.poster} duration={first?.duration ?? piece.duration} cuts={first?.cuts ?? piece.cuts} hook={first ? undefined : piece.hook} struck={first ? undefined : struck} skips={skips} lostAt={first ? piece.reads[0].lostAt : null} onTime={onTime} label={`${piece.title}${first ? ", first cut" : ""}`} className="aspect-[9/16] w-full max-w-[21rem] lg:h-full lg:max-h-[42rem] lg:w-auto lg:max-w-none" />
  );
}
