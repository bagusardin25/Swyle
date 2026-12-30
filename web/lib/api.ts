import type { Change } from "./corrections";
import { ACCOUNTS, MOMENTS, PIECES, PORTRAIT, RESULTS, RULES, RUN, RUN_LENGTH, VIDEO } from "./sample";
import type { Account, Moment, Piece, Platform, Result, ReviewState, Rule, RuleCheck, SourceVideo, TeamEvent, Trait } from "./types";

/**
 * The one door to the backend. Every call has a sample answer, so the app works without the Rust
 * service; set NEXT_PUBLIC_USE_MOCK=false to talk to the real one at the same paths.
 */
export const SAMPLE = process.env.NEXT_PUBLIC_USE_MOCK !== "false";
const UPLOAD = process.env.NEXT_PUBLIC_UPLOAD_ORIGIN ?? "";

export type Week = { video: SourceVideo | null; moments: Moment[]; pieces: Piece[]; review: Record<string, ReviewState>; strikes: Record<string, string[]>; posted: string[] };
/** The creator's Mind: whether we can reach it, what it has left to think with, and what it still has to hear. */
export type MindState = { on: boolean; name: string; awake: boolean; cognition: number | null; trouble: string | null; known: number; waiting: number };
export type Edit = { where: string; before: string; after: string };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** An answer the server wrote for a person to read. Anything else gets the caller's own words. */
export class Told extends Error {}
export const why = (error: unknown, otherwise: string) => (error instanceof Told ? error.message : otherwise);
const told = (status: number, text: string) => (text && text.length < 300 && !text.startsWith("<") && status !== 500 && status < 502 ? new Told(text) : new Error(`The server answered ${status}`));

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, keepalive: method === "POST" && path.endsWith("/review") });
  if (!response.ok) throw told(response.status, await response.text().catch(() => ""));
  return response.status === 204 ? (undefined as T) : response.json();
}
async function answer<T>(sample: T, live: () => Promise<T>, ms = 250): Promise<T> {
  if (!SAMPLE) return live();
  await pause(ms);
  return structuredClone(sample);
}

/** Sends the file itself, telling how far it has come. `fetch` can't do that yet. */
function send(video: File, note: string, progress: (share: number) => void): Promise<{ id: string }> {
  const form = new FormData();
  form.set("note", note);
  form.set("file", video);
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${UPLOAD}/api/videos`);
    request.upload.onprogress = (event) => { if (event.lengthComputable) progress(event.loaded / event.total); };
    request.onload = () => (request.status < 300 ? resolve(JSON.parse(request.responseText)) : reject(told(request.status, request.responseText)));
    request.onerror = () => reject(new Error("The upload stopped"));
    request.send(form);
  });
}

/** Only the words travel back. The server already has the rest. */
const written = (piece: Piece) => ({ caption: piece.caption, hashtags: piece.hashtags, posts: piece.kind === "text" ? piece.posts : undefined, slides: piece.kind === "slides" ? piece.slides.map(({ heading, body }) => ({ heading, body })) : undefined });

const SAMPLE_WEEK: Week = { video: { id: VIDEO.id, title: VIDEO.title, length: VIDEO.length, idea: "", stage: "ready", working: false, problem: null }, moments: MOMENTS, pieces: PIECES, review: {}, strikes: {}, posted: [] };

export const api = {
  week: (id: string) => answer<Week>(SAMPLE_WEEK, () => call("GET", `/weeks/${id}`)),
  mind: () => call<MindState>("GET", "/mind"),
  rules: () => answer<Rule[]>(RULES, () => call("GET", "/rules")),
  accounts: () => answer<Account[]>(ACCOUNTS, () => call("GET", "/accounts")),
  results: (weekId: string) => answer<Result[]>(RESULTS, () => call("GET", `/results/${weekId}`)),
  portrait: () => answer<Trait[]>(PORTRAIT, () => call("GET", "/portrait")),
  crossTrait: (id: string, crossed: boolean) => answer<void>(undefined, () => call("PATCH", `/portrait/${id}`, { crossed }), 60),
  upload: (video: File | "sample", note: string, progress: (share: number) => void = () => {}) => (video === "sample" ? answer({ id: "sample" }, () => Promise.reject(new Error("Choose a file"))) : send(video, note, progress)),
  resume: (videoId: string) => answer<void>(undefined, () => call("POST", `/videos/${videoId}/resume`)),
  piece: (id: string) => call<{ piece: Piece; review: ReviewState; strikes: string[]; posted: boolean }>("GET", `/pieces/${id}`),
  review: (id: string, review: { approve?: boolean; piece?: Piece; strikes?: string[] }) => answer<void>(undefined, () => call("POST", `/pieces/${id}/review`, { ...review, piece: review.piece && written(review.piece) }), 120),
  /** The video to upload, made again first if words were cut since. */
  file: (id: string) => call<{ file: string }>("POST", `/pieces/${id}/file`),
  posted: (id: string, posted: boolean) => answer<void>(undefined, () => call("POST", `/pieces/${id}/posted`, { posted }), 60),
  revive: (momentId: string) => answer<void>(undefined, () => call("POST", `/moments/${momentId}/revive`), 500),
  privacy: (momentId: string, secret: boolean) => answer<void>(undefined, () => call("POST", `/moments/${momentId}/privacy`, { private: secret }), 60),
  correct: (id: string, said: string) => call<{ rule: string; change: Change; edits: Edit[]; piece: Piece; strikes: string[] }>("POST", `/pieces/${id}/correct`, { said }),
  readRule: (said: string) => call<{ rule: string; change: Change }>("POST", "/rules/read", { said }),
  checkRule: (change: Change, scope: Rule["scope"], but?: string) => call<RuleCheck>("POST", "/rules/new/check", { change, scope, but }),
  acceptRule: (rule: Rule, change: Change, but?: string) => call<{ mind: boolean; missed: boolean; changed: { piece: Piece; strikes: string[] }[] }>("POST", `/rules/${rule.id}/accept`, { rule, change, but }),
  retireRule: (id: string) => answer<void>(undefined, () => call("DELETE", `/rules/${id}`), 60),
  connect: (id: string) => answer<{ url?: string }>({}, () => call("POST", `/accounts/${id}/connect`), 900),
  updateAccount: (id: string, patch: Partial<Account>) => answer<void>(undefined, () => call("PATCH", `/accounts/${id}`, patch), 120),
  forgetPattern: (id: string, pattern: string) => answer<void>(undefined, () => call("DELETE", `/accounts/${id}/patterns/${pattern}`), 60),
  disconnect: (id: string, memory: "keep" | "forget") => answer<{ mind: boolean }>({ mind: false }, () => call("DELETE", `/accounts/${id}?memory=${memory}`), 300),
  send: (id: string, accountId: string) => answer<void>(undefined, () => call("POST", `/pieces/${id}/send`, { accountId }), 900),
};
export type { Platform };

/** How far Mara is through the recording, and the seconds she probably still needs. */
export type Progress = { share: number; left: number | null };
type Following = { listening?: (progress: Progress) => void;  event: (event: TeamEvent) => void; time: (t: number) => void; failed: (problem?: string) => void; done: () => void };

/** Follows the team at work. Returns a function that stops listening. */
export function follow(videoId: string, from: number, on: Following): () => void {
  if (!SAMPLE) return listen(videoId, from, on);
  const started = performance.now() - from * 1000;
  let sent = RUN.filter((event) => event.at <= from).length;
  const timer = setInterval(() => {
    const t = (performance.now() - started) / 1000;
    while (sent < RUN.length && RUN[sent].at <= t) on.event(RUN[sent++]);
    on.time(Math.min(t, RUN_LENGTH));
    if (t >= RUN_LENGTH) { clearInterval(timer); on.done(); }
  }, 100);
  return () => clearInterval(timer);
}

/** Keeps listening through a dropped connection, picking up after the last thing it heard. */
function listen(videoId: string, from: number, on: Following): () => void {
  let stream: EventSource, timer: ReturnType<typeof setTimeout>, last = from, misses = 0, over = false;
  const open = () => {
    stream = new EventSource(`/api/videos/${videoId}/events?from=${last}`);
    stream.onopen = () => { misses = 0; };
    stream.onmessage = (message) => { const event = JSON.parse(message.data) as TeamEvent; last = event.at; on.event(event); on.time(event.at); };
    stream.addEventListener("listening", (message) => { const now = JSON.parse((message as MessageEvent).data) as Progress; on.listening?.(now); });
    stream.addEventListener("done", () => { stop(); on.done(); });
    stream.addEventListener("stopped", (message) => { stop(); on.failed((JSON.parse((message as MessageEvent).data) as { problem?: string }).problem); });
    stream.onerror = () => { stream.close(); if (over) return; if (++misses > 5) { stop(); on.failed(); } else timer = setTimeout(open, Math.min(8000, 1000 * misses)); };
  };
  const stop = () => { over = true; clearTimeout(timer); stream.close(); };
  open();
  return stop;
}
