import type { Cut, Word } from "./types";

/** Spreads words over a stretch of time, longer words taking longer. */
export function timeWords(text: string, start: number, duration: number): Word[] {
  const parts = text.split(/\s+/).filter(Boolean);
  const lead = 0.25;
  const tail = 0.5;
  const weights = parts.map((part) => part.length + (/[.,?!]$/.test(part) ? 5 : 2));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const span = Math.max(0.1, duration - lead - tail);
  let at = start + lead;
  return parts.map((part, index) => {
    const length = (weights[index] / total) * span;
    const word = { text: part, start: at, end: at + length };
    at += length;
    return word;
  });
}

export const wordKey = (cutIndex: number, wordIndex: number) => `${cutIndex}:${wordIndex}`;

/**
 * Stretches of a piece to skip once words are struck out. A run of struck words is removed up to
 * the next kept word, so the cut always lands in a pause. A cut with no words left goes entirely.
 */
export function skipRanges(cuts: Cut[], struck: ReadonlySet<string>): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  cuts.forEach((cut, cutIndex) => {
    const gone = cut.words.map((_, wordIndex) => struck.has(wordKey(cutIndex, wordIndex)));
    if (gone.length > 0 && gone.every(Boolean)) {
      ranges.push({ start: cut.start, end: cut.end });
      return;
    }
    let from: number | null = null;
    cut.words.forEach((word, index) => {
      if (gone[index] && from === null) from = index === 0 ? cut.start : word.start;
      if (!gone[index] && from !== null) {
        ranges.push({ start: from, end: word.start });
        from = null;
      }
    });
    if (from !== null) ranges.push({ start: from, end: cut.end });
  });
  return ranges.reduce<{ start: number; end: number }[]>((merged, range) => {
    const last = merged.at(-1);
    if (last && range.start - last.end < 0.05) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
    return merged;
  }, []);
}

/** Where playback should be: outside every skipped stretch. */
export function playableTime(time: number, skips: { start: number; end: number }[]): number {
  for (const skip of skips) if (time >= skip.start - 0.01 && time < skip.end) return skip.end;
  return time;
}

export function keptDuration(duration: number, skips: { start: number; end: number }[]): number {
  return Math.max(0, duration - skips.reduce((sum, skip) => sum + skip.end - skip.start, 0));
}

/** A wait in words, rounded the way a person would say it. */
export function wait(seconds: number): string {
  if (seconds < 45) return "less than a minute";
  const minutes = Math.round(seconds / 60);
  return minutes <= 1 ? "about a minute" : `about ${minutes} minutes`;
}

export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
