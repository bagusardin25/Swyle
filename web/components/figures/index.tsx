"use client";

import { Component, lazy, type ReactNode, type RefObject, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { scroll } from "@/lib/scroll";
import { TEAM } from "@/lib/team";
import type { TeammateId } from "@/lib/types";
import { Face } from "../ui";
import { bindPointer } from "./pointer";
import { type Feel, ROOM, type Touch, VIEW } from "./size";

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => { const query = window.matchMedia("(prefers-reduced-motion: reduce)"); const update = () => setReduced(query.matches); update(); query.addEventListener("change", update); return () => query.removeEventListener("change", update); }, []);
  return reduced;
}

/** Builds scenes one at a time while the browser is idle, so scrolling never waits for one. */
const queue: (() => void)[] = [];
let busy = false;
function whenIdle(job: () => void) {
  queue.push(job);
  const next = () => { const run = queue.shift(); if (!run) { busy = false; return; } if (Math.abs(scroll.speed) > 2) { queue.unshift(run); setTimeout(next, 200); return; } run(); setTimeout(wait, 220); };
  const wait = () => ("requestIdleCallback" in window ? requestIdleCallback(next, { timeout: 1500 }) : setTimeout(next, 120));
  if (!busy) { busy = true; setTimeout(wait, 500); }
  return () => { const at = queue.indexOf(job); if (at >= 0) queue.splice(at, 1); };
}

const Scene = lazy(() => import("./scene"));

/** Some laptops have WebGL switched off. The flat drawing of the same character stands in there. */
class Drawn extends Component<{ otherwise: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.otherwise : this.props.children; }
}

/**
 * The team as living desk things. They drop in, breathe, watch the pointer, wake up when it comes
 * close, get ticklish when it rubs them, and answer a tap differently each time.
 */
export function Figures({ ids, className = "", label, zoom = 1, spread = 3.1, shadow = 0.24, progress, cue, feel, active, bleed = 0, sky = bleed * 0.6, quiet = false }: {
  ids: TeammateId[]; className?: string; label: string; zoom?: number; spread?: number; shadow?: number; progress?: RefObject<number>; cue?: string | number; feel?: Feel; quiet?: boolean;
  /** Everyone shares one spot and only this one is on stage. The rest leave and come back in their own way. */
  active?: TeammateId;
  /** Extra stage on both sides, so nobody is cut off while walking in. The parent has to clip it. */
  bleed?: number;
  /** The same above them, for jumps and for those who come down from the ceiling. */
  sky?: number;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false), [seen, setSeen] = useState(false), [arrived, setArrived] = useState(false);
  const [ready, setReady] = useState<TeammateId[]>(active ? [active] : ids);
  const [talk, setTalk] = useState<{ id: TeammateId; line: string; key: number } | null>(null);
  const reduced = useReducedMotion();
  const touches = useMemo(() => Object.fromEntries(ids.map((id) => [id, { over: false, rub: 0, taps: 0 } as Touch])) as Record<TeammateId, Touch>, [ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = useRef("");
  useEffect(() => {
    bindPointer();
    const node = holder.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
      if (entry.isIntersecting) setSeen(true);
      if (entry.intersectionRatio >= 0.4) setArrived(true);
    }, { rootMargin: "40px", threshold: [0, 0.4] });
    observer.observe(node);
    const cancel = whenIdle(() => setSeen(true));
    return () => { observer.disconnect(); cancel(); };
  }, []);
  // Get the understudies dressed while nothing else is going on.
  const next = active && seen ? (ready.includes(active) ? ids.find((id) => !ready.includes(id)) : active) : undefined;
  useEffect(() => { if (!next) return; if (next === active) { setReady((old) => [...old, next]); return; } return whenIdle(() => setReady((old) => (old.includes(next) ? old : [...old, next]))); }, [next, active]);
  useEffect(() => { if (!talk) return; const timer = setTimeout(() => setTalk(null), 2600); return () => clearTimeout(timer); }, [talk]);

  const need = ROOM + (active ? 0 : (ids.length - 1) * spread), place = (index: number) => (active ? 0 : (index - (ids.length - 1) / 2) * spread);
  const shown = active ? [active] : ids;
  // One unit of the scene in CSS, so the tap areas and speech bubbles sit exactly on the figures.
  const unit = `min(${(100 * zoom) / VIEW}cqh, ${100 / need}cqw)`;
  const middle = (index: number) => `calc(50% + ${place(index)} * ${unit})`;
  const tap = (id: TeammateId) => {
    touches[id].taps++;
    if (quiet) return;
    const lines = TEAM[id].quips.filter((line) => line !== last.current), line = lines[Math.floor(Math.random() * lines.length)];
    last.current = line; setTalk({ id, line, key: Date.now() });
  };
  return (
    <div ref={holder} className={`[container-type:size] ${/\b(absolute|fixed|sticky)\b/.test(className) ? "" : "relative"} ${className}`} role="group" aria-label={label}>
      {seen && (
        <Drawn otherwise={shown.map((id) => <span key={id} aria-hidden="true" style={{ left: middle(ids.indexOf(id)), width: `calc(2.4 * ${unit})`, bottom: `calc(0.35 * ${unit})` }} className="absolute -translate-x-1/2"><Face id={id} className="h-auto w-full" /></span>)}>
          <Suspense fallback={null}><Scene {...{ ids, ready, active, arrived, visible, reduced, touches, place, zoom, need, bleed, sky, shadow, progress, cue, feel }} /></Suspense>
        </Drawn>
      )}
      {shown.map((id) => (
        <button key={id} type="button" aria-label={`Say hi to ${TEAM[id].name}`} style={{ left: middle(ids.indexOf(id)), width: `calc(2.7 * ${unit})`, height: `calc(2.9 * ${unit})`, bottom: `calc(0.3 * ${unit})` }} onClick={() => tap(id)} className="absolute -translate-x-1/2 touch-manipulation rounded-[40%] focus-visible:-outline-offset-4"
          onPointerEnter={() => { touches[id].over = true; }} onPointerLeave={() => { touches[id].over = false; }} onPointerCancel={() => { touches[id].over = false; }} onPointerUp={(event) => { if (event.pointerType === "touch") touches[id].over = false; }} onPointerMove={(event) => { touches[id].rub += Math.abs(event.movementX) + Math.abs(event.movementY); }} />
      ))}
      <div aria-live="polite" className="pointer-events-none">
        {talk && <p key={talk.key} style={{ left: middle(ids.indexOf(talk.id)), width: "max-content", maxWidth: "min(15rem, 92cqw)", bottom: `min(calc(3.1 * ${unit}), 100cqh - 3.2rem)` }} className="quip absolute z-10 rounded-[20px] bg-paper px-4 py-2.5 text-center text-lg font-bold leading-tight text-ink shadow-[0_6px_0_rgb(23_18_28/0.16)]">{talk.line}</p>}
      </div>
    </div>
  );
}
