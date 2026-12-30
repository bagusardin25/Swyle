import { PLATFORM } from "./team";
import type { Piece, Platform, Rule, RuleCheck } from "./types";
import { wordKey } from "./cuts";

/** What a correction does, in a form that can be tried on any piece. */
export type Change =
  | { do: "ban"; phrase: string }
  | { do: "no-question-opening" }
  | { do: "shorter" }
  | { do: "fewer-tags"; keep: number }
  | { do: "no-exclamation" }
  /** Needs a writer, so only the server can carry it out. `test` says how to tell if a text breaks it. */
  | { do: "rewrite"; instruction: string; test: string };

const clean = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, "").replace(/\s+/g, " ").trim();
const sentences = (text: string) => text.match(/[^.!?\n]+[.!?]*\s*|\n+/g) ?? [];

/** Understands the common ways a creator corrects a post. Anything else returns null and stays a note. */
export function understand(said: string): Change | null {
  const text = said.trim();
  if (/question/i.test(text) && /(start|open|begin|first|hook)/i.test(text)) return { do: "no-question-opening" };
  if (/\b(no|zero|drop|remove|without)\b[^.]*hashtags?/i.test(text)) return { do: "fewer-tags", keep: 0 };
  if (/\b(fewer|less|too many)\b[^.]*hashtags?/i.test(text)) return { do: "fewer-tags", keep: 2 };
  if (/exclamation/i.test(text)) return { do: "no-exclamation" };
  if (/\b(shorter|too long|cut it down|tighter)\b/i.test(text)) return { do: "shorter" };
  const banned = /(?:never|don'?t|do not|stop|avoid|without|remove|drop|no more)\s+(?:ever\s+)?(?:say(?:ing)?|us(?:e|ing)|writ(?:e|ing)|call(?:ing)? (?:it|this|them)|the word|the phrase)?\s*(?:the (?:word|phrase)\s+)?["“'‘]([^"”’]+?)["”'’]/i.exec(text)
    ?? /(?:never|don'?t|do not|stop|avoid)\s+(?:ever\s+)?(?:say(?:ing)?|us(?:e|ing)|writ(?:e|ing))\s+(?:the word\s+)?([\p{L}\p{N}' -]{2,30}?)[.!]?$/iu.exec(text);
  if (banned) return { do: "ban", phrase: clean(banned[1]) };
  return null;
}

export function describe(change: Change): string {
  if (change.do === "ban") return `Never say “${change.phrase}”.`;
  if (change.do === "no-question-opening") return "Never open with a question.";
  if (change.do === "shorter") return "Keep captions to two sentences.";
  if (change.do === "no-exclamation") return "No exclamation marks.";
  if (change.do === "rewrite") return change.instruction;
  return change.keep === 0 ? "No hashtags." : `No more than ${change.keep} hashtags.`;
}

const hasPhrase = (text: string, phrase: string) => ` ${clean(text)} `.includes(` ${phrase} `);

function fixText(text: string, change: Change, opening: boolean): string {
  if (change.do === "no-exclamation") return text.replace(/!+/g, ".");
  const parts = sentences(text);
  if (change.do === "ban") {
    const kept = parts.filter((part) => !hasPhrase(part, change.phrase));
    return kept.length === parts.length ? text : kept.join("").trim();
  }
  if (change.do === "no-question-opening" && opening) {
    const first = parts.findIndex((part) => part.trim());
    if (first >= 0 && parts[first].trim().endsWith("?") && parts.length > first + 1) return parts.slice(first + 1).join("").trim();
  }
  if (change.do === "shorter" && opening) {
    const real = parts.filter((part) => part.trim());
    if (real.length > 2) return real.slice(0, 2).join("").trim();
  }
  return text;
}

/** Spoken words a change removes, as keys into the piece's transcript. */
export function wordsToStrike(piece: Piece, change: Change): string[] {
  if (piece.kind !== "video" || change.do !== "ban") return [];
  const target = change.phrase.split(" ");
  const keys: string[] = [];
  piece.cuts.forEach((cut, cutIndex) => cut.words.forEach((_, at) => {
    if (!target.every((word, offset) => clean(cut.words[at + offset]?.text ?? "") === word)) return;
    // Drop the whole sentence the phrase sits in, so what is left still sounds like a person.
    let from = at, to = at + target.length - 1;
    while (from > 0 && !/[.?!]$/.test(cut.words[from - 1].text)) from--;
    while (to < cut.words.length - 1 && !/[.?!]$/.test(cut.words[to].text)) to++;
    for (let index = from; index <= to; index++) keys.push(wordKey(cutIndex, index));
  }));
  return keys;
}

export type Applied = { piece: Piece; strikes: string[]; changes: { where: string; before: string; after: string }[] };

export function applyChange(piece: Piece, change: Change): Applied {
  const changes: Applied["changes"] = [];
  const edit = (where: string, before: string, opening = true) => {
    const after = fixText(before, change, opening);
    if (after !== before) changes.push({ where, before, after });
    return after;
  };
  const next: Piece = structuredClone(piece);
  next.caption = edit("Caption", piece.caption);
  if (next.kind === "text") next.posts = next.posts.map((post, index) => edit(next.posts.length > 1 ? `Post ${index + 1}` : "Post", post, index === 0)).filter(Boolean);
  if (next.kind === "slides") next.slides = next.slides.map((slide, index) => ({ ...slide, body: edit(`Slide ${index + 1}`, slide.body, false) }));
  if (change.do === "fewer-tags" && next.hashtags.length > change.keep) {
    const after = next.hashtags.slice(0, change.keep);
    changes.push({ where: "Hashtags", before: next.hashtags.join(" "), after: after.join(" ") || "None" });
    next.hashtags = after;
  }
  const strikes = wordsToStrike(piece, change);
  if (strikes.length && piece.kind === "video") {
    const gone = new Set(strikes);
    const line = (keep: boolean) => piece.cuts.flatMap((cut, c) => cut.words.filter((_, w) => keep || !gone.has(wordKey(c, w))).map((word) => word.text)).join(" ");
    changes.push({ where: "Spoken", before: line(true), after: line(false) });
  }
  return { piece: next, strikes, changes };
}

export const inScope = (scope: Rule["scope"], platform: Platform) => scope === "everywhere" || scope.includes(platform);

/** Tries a rule on everything already approved, so a new rule never quietly contradicts an old yes. */
export function checkRule(change: Change, scope: Rule["scope"], approved: Piece[]): RuleCheck {
  const clashes: RuleCheck["clashes"] = [];
  let fits = 0;
  for (const piece of approved) {
    if (!inScope(scope, piece.platform)) continue;
    const { changes } = applyChange(piece, change);
    if (changes.length) clashes.push({ pieceTitle: piece.title, platform: piece.platform, line: changes[0].before });
    else fits++;
  }
  return { fits, clashes };
}

export const scopeName = (scope: Rule["scope"]) => (scope === "everywhere" ? "Everywhere" : scope.map((platform) => PLATFORM[platform].name).join(", "));
