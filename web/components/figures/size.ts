/** What the page tells a figure: someone is touching it, stroking it, or has just tapped it. */
export type Touch = { over: boolean; rub: number; taps: number };
/** How a figure takes the news when `cue` changes. */
export type Feel = "happy" | "puzzled";
export const VIEW = 3.88;
/** Room a figure needs from side to side, arms and tricks included. */
export const ROOM = 3.4;
