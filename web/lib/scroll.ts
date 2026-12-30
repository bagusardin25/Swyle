"use client";

import Lenis from "lenis";
import { type RefObject, useEffect } from "react";

/** Where the page is and how fast it moves. Figures lean into it; the marquee speeds up with it. */
export const scroll = { y: 0, speed: 0 };
export const calm = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** How far `value` is between two points, eased at both ends. */
export const span = (value: number, from: number, to: number) => { const t = clamp((value - from) / (to - from)); return t * t * (3 - 2 * t); };

type Box = { top: number; height: number; screen: number };
type Item = { node: HTMLElement; draw: (box: Box) => void };
const items = new Set<Item>();
let stale = true;
export const refresh = () => { stale = true; };

/** One loop for the whole page: read every position first, then draw, so nothing forces a second layout. */
export function useSmoothScroll() {
  useEffect(() => {
    const still = calm();
    const lenis = still ? null : new Lenis({ autoRaf: false, lerp: 0.11, wheelMultiplier: 0.95, anchors: true });
    let frame = 0, last = -1;
    const loop = (time: number) => {
      lenis?.raf(time);
      const y = window.scrollY, step = last < 0 ? 0 : y - last;
      scroll.y = y; scroll.speed += (step - scroll.speed) * 0.2;
      if (Math.abs(scroll.speed) < 0.01) scroll.speed = 0;
      if (stale || step !== 0) {
        stale = false; last = y;
        const screen = window.innerHeight, list = [...items];
        const boxes = list.map(({ node }) => { const box = node.getBoundingClientRect(); return { top: box.top, height: box.height, screen }; });
        list.forEach((item, index) => { const box = boxes[index]; if (box.top < screen * 1.4 && box.top + box.height > -screen * 0.6) item.draw(box); });
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    const watch = new ResizeObserver(refresh);
    watch.observe(document.body);
    window.addEventListener("resize", refresh);
    return () => { cancelAnimationFrame(frame); lenis?.destroy(); watch.disconnect(); window.removeEventListener("resize", refresh); scroll.speed = 0; };
  }, []);
}

/** Calls `draw` with an element's place on screen whenever the page moves. Keep it to transforms and opacity. */
export function useScrub(ref: RefObject<HTMLElement | null>, draw: (box: Box) => void) {
  useEffect(() => {
    if (!ref.current) return;
    const item = { node: ref.current, draw };
    items.add(item); refresh();
    return () => { items.delete(item); };
  // The drawing function only touches refs, so it never needs to be swapped.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
}
