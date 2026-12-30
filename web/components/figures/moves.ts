import type { TeammateId } from "@/lib/types";

/** A body's offset from standing still. `sy` stretches it upward. */
export type Pose = { x: number; y: number; rx: number; ry: number; rz: number; size: number; sy: number };
export type Move = { lasts: number; at: (t: number) => Partial<Pose> };
export const REST: Pose = { x: 0, y: 0, rx: 0, ry: 0, rz: 0, size: 1, sy: 0 };

const { sin, cos, abs, PI, min, max } = Math;
const out = (t: number) => 1 - (1 - t) ** 3;
const inOut = (t: number) => t * t * (3 - 2 * t);
const back = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const elastic = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - 2 ** (-9 * t) * cos(t * 13));
/** Up and back down once. */
const arch = (t: number) => sin(PI * min(1, max(0, t)));

/** How each one comes in. Played backwards, it's how they leave. */
export const ARRIVE: Record<TeammateId, Move> = {
  // Rolls in like the ball he is.
  sam: { lasts: 1.25, at: (t) => { const x = -5.4 * (1 - out(t)), a = -x / 1.35; return { x: x + sin(-a) * -1.35, y: 1.35 - cos(a) * 1.35, rz: a }; } },
  // Peeks up from below, then steps out.
  mara: { lasts: 1.3, at: (t) => ({ y: t < 0.45 ? -3.4 + 1.5 * out(t / 0.45) : t < 0.6 ? -1.9 : -1.9 * (1 - back((t - 0.6) / 0.4)), rz: t < 0.6 ? 0.12 * arch(t / 0.6) : 0 }) },
  // Lands once, flat and final.
  idris: { lasts: 0.5, at: (t) => ({ y: 4.6 * (1 - t * t) }) },
  // Three hungry hops.
  juno: { lasts: 1.15, at: (t) => ({ x: 5 * (1 - t), y: abs(sin(t * PI * 3)) * (1.1 - t * 0.5), rz: -0.14 * sin(t * PI * 6), ry: -0.7 * (1 - t) }) },
  // Tiptoes, stops, looks, tiptoes.
  vera: { lasts: 1.7, at: (t) => { const p = t < 0.35 ? inOut(t / 0.35) * 0.55 : t < 0.55 ? 0.55 : 0.55 + inOut((t - 0.55) / 0.45) * 0.45; return { x: -4.4 * (1 - p), y: abs(sin(p * PI * 6)) * 0.16, rz: -0.13 * arch(t), ry: 0.9 * (1 - p) }; } },
  // Unwinds on the way down.
  odette: { lasts: 1.5, at: (t) => ({ y: 3.6 * (1 - inOut(t)), ry: -PI * 5 * (1 - out(t)) }) },
  // Reels herself in along her own tape.
  nadia: { lasts: 1.0, at: (t) => ({ x: -4.8 * (1 - back(t)), rz: 0.2 * (1 - t) * sin(t * 16) }) },
  // Bounces across the room.
  kiki: { lasts: 1.35, at: (t) => ({ x: 4.8 * (1 - t), y: abs(sin(t * PI * 4)) * (1.5 - t), rz: 0.22 * sin(t * PI * 4) * (1 - t) }) },
  // Drifts down like a feather.
  lune: { lasts: 2.0, at: (t) => { const p = 1 - inOut(t); return { x: sin(t * PI * 2.5) * 1.1 * p, y: 3.5 * p, rz: cos(t * PI * 2.5) * 0.4 * p }; } },
  // Heavy: tips over the edge and rocks upright.
  theo: { lasts: 1.2, at: (t) => ({ y: t < 0.38 ? 4.4 * (1 - (t / 0.38) ** 2) : 0, rz: t < 0.38 ? -0.4 : -0.4 * (1 - t) / 0.62 * cos((t - 0.38) * 17) }) },
  // Slides along the counter.
  priya: { lasts: 1.05, at: (t) => ({ x: 5 * (1 - out(t)), rz: 0.26 * (1 - t) * (1 - t) - 0.16 * arch((t - 0.55) / 0.45) }) },
  // Pops up mid-sentence.
  dex: { lasts: 0.85, at: (t) => ({ size: max(0.001, elastic(t)), rz: 0.35 * (1 - t) * cos(t * 18) }) },
};

/** What each one gets up to when nobody asks. */
export const ANTIC: Record<TeammateId, Move> = {
  // A long yawn that sinks into a slump.
  sam: { lasts: 2.4, at: (t) => ({ sy: t < 0.5 ? 0.13 * arch(t * 2) : -0.12 * arch((t - 0.5) * 2), rx: -0.16 * arch(t * 1.6), rz: 0.1 * arch((t - 0.4) / 0.6) }) },
  // Loses herself in the song.
  mara: { lasts: 2.6, at: (t) => ({ rz: sin(t * PI * 8) * 0.13 * arch(t), sy: -abs(sin(t * PI * 8)) * 0.07 * arch(t), x: sin(t * PI * 4) * 0.16 * arch(t) }) },
  // Stands taller, then stamps it.
  idris: { lasts: 1.2, at: (t) => ({ sy: t < 0.6 ? 0.1 * inOut(t / 0.6) : -0.16 * arch((t - 0.6) / 0.4), y: t < 0.6 ? 0.32 * inOut(t / 0.6) : 0.32 * (1 - min(1, (t - 0.6) / 0.12)) }) },
  // Chases a crumb and comes back.
  juno: { lasts: 1.9, at: (t) => ({ x: sin(t * PI * 2) * 0.62, y: abs(sin(t * PI * 6)) * 0.28, ry: cos(t * PI * 2) * 0.55 * arch(t) }) },
  // Bends down to inspect the floor.
  vera: { lasts: 2.2, at: (t) => ({ rx: 0.36 * arch(t), x: sin(t * PI * 2) * 0.32, ry: sin(t * PI * 4) * 0.3 * arch(t) }) },
  // One slow pirouette.
  odette: { lasts: 1.9, at: (t) => ({ ry: PI * 2 * inOut(t), y: 0.22 * arch(t), sy: 0.05 * arch(t) }) },
  // Measures herself against the wall.
  nadia: { lasts: 1.8, at: (t) => ({ sy: t < 0.7 ? 0.2 * elastic(t / 0.7) : 0.2 * (1 - inOut((t - 0.7) / 0.3)), ry: 0.3 * arch(t) }) },
  // Three jumps, each higher.
  kiki: { lasts: 1.6, at: (t) => ({ y: abs(sin(t * PI * 3)) * (0.35 + t * 0.75), rz: sin(t * PI * 3) * 0.16 }) },
  // A lazy barrel roll in the air.
  lune: { lasts: 3.2, at: (t) => ({ rz: -PI * 2 * inOut(t), y: 0.25 * arch(t) }) },
  // A shimmy from foot to foot.
  theo: { lasts: 1.9, at: (t) => ({ rz: sin(t * PI * 6) * 0.17 * arch(t), x: sin(t * PI * 6) * 0.14 * arch(t) }) },
  // Leans over to pour someone a cup.
  priya: { lasts: 2.0, at: (t) => ({ rz: -0.42 * arch(t) ** 1.5, y: 0.18 * arch(t), x: 0.2 * arch(t) }) },
  // Can't get the words out fast enough.
  dex: { lasts: 1.3, at: (t) => ({ sy: sin(t * PI * 12) * 0.06 * arch(t), rz: sin(t * PI * 8) * 0.07 * arch(t), y: abs(sin(t * PI * 5)) * 0.14 * arch(t) }) },
};
