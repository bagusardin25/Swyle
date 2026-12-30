import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, keptDuration, playableTime, skipRanges, timeWords, wordKey, wait } from "./cuts";
import type { Cut } from "./types";

const cut = (start: number, end: number, text: string): Cut => ({ momentId: "m", start, end, words: timeWords(text, start, end - start) });

test("words stay in order and inside their stretch", () => {
  const words = timeWords("Only this lamp moves.", 5, 4);
  assert.equal(words.length, 4);
  assert.ok(words[0].start >= 5 && words.at(-1)!.end <= 9);
  words.slice(1).forEach((word, index) => assert.ok(word.start >= words[index].end - 1e-9));
});

test("a struck run is skipped up to the next kept word", () => {
  const cuts = [cut(0, 4, "one two three four")];
  const ranges = skipRanges(cuts, new Set([wordKey(0, 1), wordKey(0, 2)]));
  assert.deepEqual(ranges, [{ start: cuts[0].words[1].start, end: cuts[0].words[3].start }]);
});

test("striking the opening words also removes the silence before them", () => {
  const cuts = [cut(0, 4, "so basically watch this")];
  assert.equal(skipRanges(cuts, new Set([wordKey(0, 0)]))[0].start, 0);
});

test("a cut with nothing left goes entirely, and neighbours merge", () => {
  const cuts = [cut(0, 2, "a b"), cut(2, 4, "c d")];
  const all = new Set([wordKey(0, 0), wordKey(0, 1), wordKey(1, 0), wordKey(1, 1)]);
  assert.deepEqual(skipRanges(cuts, all), [{ start: 0, end: 4 }]);
  assert.equal(keptDuration(4, skipRanges(cuts, all)), 0);
});

test("playback jumps out of a skipped stretch", () => {
  const skips = [{ start: 1, end: 2 }];
  assert.equal(playableTime(1.4, skips), 2);
  assert.equal(playableTime(2, skips), 2);
  assert.equal(playableTime(0.5, skips), 0.5);
});

test("clock pads seconds", () => {
  assert.equal(clock(144), "2:24");
  assert.equal(clock(5), "0:05");
});

test("says a wait the way a person would", () => {
  assert.deepEqual([10, 60, 95, 540].map(wait), ["less than a minute", "about a minute", "about 2 minutes", "about 9 minutes"]);
});
