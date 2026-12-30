"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, SAMPLE, type Week, why } from "./api";
import { type Applied, applyChange, type Change, checkRule, describe, inScope, understand } from "./corrections";
import { APPROVED_BEFORE, SPARES } from "./sample";
import type { Account, Moment, Piece, Platform, ReviewState, Rule, RuleCheck, SourceVideo, Trait } from "./types";

type State = Week & {
  rules: Rule[];
  accounts: Account[];
  /** Null until we've listened to a video. */
  traits: Trait[] | null;
  /** Corrections the sample can't act on by itself, kept word for word. */
  notes: { pieceId: string; text: string }[];
  /** Private moments the creator has already answered about. */
  answered: string[];
  run: "running" | "failed" | "done";
  runAt: number;
  mondayReply: string | null;
};

/** A correction the team has understood, and what it would do to the post it was about. */
export type Reading = { change: Change; rule: string; preview: Applied | null };

type Store = State & {
  status: "loading" | "ready" | "error";
  reload: () => void;
  /** Fetches the week again without hiding what's on screen. */
  refresh: () => Promise<void>;
  set: (patch: Partial<State> | ((state: State) => Partial<State>)) => void;
  approve: (id: string) => void;
  unapprove: (id: string) => void;
  editPiece: (piece: Piece) => void;
  strike: (id: string, keys: string[]) => void;
  mark: (id: string, posted: boolean) => void;
  /** Waits until everything typed into a post has reached the server. */
  settle: (id: string) => Promise<void>;
  /** Works out what a correction means. Null when it can't be carried out here. */
  read: (said: string, piece?: Piece) => Promise<Reading | null>;
  /** Tries a change on everything approved before. */
  tryRule: (change: Change, scope: Rule["scope"], but?: string) => Promise<RuleCheck>;
  /** Saves a correction to one post only. */
  applyTo: (id: string, applied: Applied) => void;
  /** Turns a reading into a lasting rule and applies it to everything still waiting. */
  makeRule: (reading: Reading, scope: Rule["scope"], from: string, pieceId?: string) => Promise<void>;
  removeRule: (id: string) => void;
  revive: (momentId: string) => Promise<Piece>;
  /** Says whether the team may use a private moment. */
  allow: (momentId: string, use: boolean) => void;
  crossOut: (traitId: string, crossed: boolean) => void;
  say: (message: string, undo?: () => void) => void;
  reset: () => void;
};

const KEY = "swyle-week-2", ANSWERS = "swyle-answers";
const Context = createContext<Store | null>(null);
const EMPTY: State = { video: null, moments: [], pieces: [], review: {}, strikes: {}, posted: [], rules: [], accounts: [], traits: null, notes: [], answered: [], run: "done", runAt: 0, mondayReply: null };

const stateOfRun = (video: SourceVideo | null): State["run"] => (!video || video.stage === "ready" ? "done" : video.working ? "running" : "failed");
const answers = (): string[] => { try { return JSON.parse(localStorage.getItem(ANSWERS) ?? "[]"); } catch { return []; } };

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(EMPTY);
  const [status, setStatus] = useState<Store["status"]>("loading");
  const [toast, setToast] = useState<{ id: number; message: string; undo?: () => void } | null>(null);
  const current = useRef(state);
  current.current = state;
  const saving = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const load = useCallback(async (fresh = false) => {
    setStatus("loading");
    try {
      const saved = fresh || !SAMPLE ? null : sessionStorage.getItem(KEY);
      if (saved) setState({ ...EMPTY, ...JSON.parse(saved) });
      else {
        const [week, rules, accounts, traits] = await Promise.all([api.week("current"), api.rules(), api.accounts(), SAMPLE ? api.portrait() : null]);
        setState({ ...EMPTY, ...week, rules, accounts, traits, run: stateOfRun(week.video), answered: SAMPLE ? ["studio"] : answers() });
      }
      setStatus("ready");
    } catch { setStatus("error"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // The sample lives in this tab. A real week lives on the server.
  useEffect(() => { if (SAMPLE && status === "ready") try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: the week just isn't kept */ } }, [state, status]);
  useEffect(() => { if (!SAMPLE && status === "ready") try { localStorage.setItem(ANSWERS, JSON.stringify(state.answered)); } catch { /* asked again next time */ } }, [state.answered, status]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(null), toast.undo ? 7000 : 4000); return () => clearTimeout(timer); }, [toast]);

  const actions = useMemo(() => {
    const set: Store["set"] = (patch) => setState((old) => { const next = { ...old, ...(typeof patch === "function" ? patch(old) : patch) }; current.current = next; return next; });
    const say: Store["say"] = (message, undo) => setToast({ id: Date.now(), message, undo });
    const failed = (error?: unknown) => say(why(error, "That didn't reach the server. Your change is still here; try again in a moment."));
    const mark = (id: string, review: ReviewState) => set((old) => ({ review: { ...old.review, [id]: review } }));
    const find = (id: string) => current.current.pieces.find((piece) => piece.id === id);

    // Typing and striking words save themselves shortly after the last change.
    const save = async (id: string) => { clearTimeout(saving.current.get(id)); saving.current.delete(id); await api.review(id, { piece: find(id), strikes: find(id)?.kind === "video" ? current.current.strikes[id] ?? [] : undefined }); };
    const later = (id: string) => { clearTimeout(saving.current.get(id)); saving.current.set(id, setTimeout(() => { save(id).catch(failed); }, 700)); };
    const settle = async (id: string) => { if (saving.current.has(id)) await save(id); };

    const merge = (changed: { piece: Piece; strikes: string[] }[]) => set((old) => ({
      pieces: old.pieces.map((piece) => changed.find((item) => item.piece.id === piece.id)?.piece ?? piece),
      strikes: { ...old.strikes, ...Object.fromEntries(changed.map((item) => [item.piece.id, item.strikes])) },
    }));
    const both = (id: string, keys: string[]) => [...new Set([...(current.current.strikes[id] ?? []), ...keys])];
    const refresh = async () => {
      if (SAMPLE) return;
      const week = await api.week("current");
      // Whatever is still being saved here is newer than what the server just said.
      set((old) => ({ ...week, pieces: week.pieces.map((piece) => (saving.current.has(piece.id) ? old.pieces.find((item) => item.id === piece.id) ?? piece : piece)), run: stateOfRun(week.video) }));
    };

    return {
      set, say, refresh, settle,
      approve: (id: string) => {
        mark(id, "approved"); clearTimeout(saving.current.get(id)); saving.current.delete(id);
        const piece = find(id);
        api.review(id, { approve: true, piece, strikes: piece?.kind === "video" ? current.current.strikes[id] ?? [] : undefined }).catch((error) => { mark(id, "waiting"); failed(error); });
      },
      unapprove: (id: string) => { mark(id, "waiting"); api.review(id, { approve: false }).catch(failed); },
      editPiece: (piece: Piece) => { set((old) => ({ pieces: old.pieces.map((item) => (item.id === piece.id ? piece : item)), review: { ...old.review, [piece.id]: "waiting" } })); later(piece.id); },
      strike: (id: string, keys: string[]) => { set((old) => ({ strikes: { ...old.strikes, [id]: keys }, review: { ...old.review, [id]: "waiting" } })); later(id); },
      mark: (id: string, posted: boolean) => { const put = (yes: boolean) => set((old) => ({ posted: yes ? [...old.posted, id] : old.posted.filter((item) => item !== id) })); put(posted); api.posted(id, posted).catch((error) => { put(!posted); failed(error); }); },
      read: async (said: string, piece?: Piece): Promise<Reading | null> => {
        // The common corrections need no model, so they answer at once.
        const change = understand(said);
        if (change) return { change, rule: describe(change), preview: piece ? applyChange(piece, change) : null };
        if (SAMPLE) return null;
        if (!piece) return { ...(await api.readRule(said)), preview: null };
        await settle(piece.id);
        const heard = await api.correct(piece.id, said);
        return { change: heard.change, rule: heard.rule, preview: { piece: heard.piece, strikes: heard.strikes, changes: heard.edits } };
      },
      tryRule: async (change: Change, scope: Rule["scope"], but?: string) => {
        if (!SAMPLE) return api.checkRule(change, scope, but);
        const { pieces, review } = current.current;
        return checkRule(change, scope, [...pieces.filter((piece) => piece.id !== but && review[piece.id] === "approved"), ...APPROVED_BEFORE]);
      },
      applyTo: (id: string, { piece, strikes, changes }: Applied) => {
        const before = { piece: find(id)!, strikes: current.current.strikes[id] ?? [], review: current.current.review[id] ?? "waiting" };
        const put = (next: Piece, keys: string[]) => { set((old) => ({ pieces: old.pieces.map((item) => (item.id === id ? next : item)), strikes: { ...old.strikes, [id]: keys }, review: { ...old.review, [id]: "waiting" } })); later(id); };
        put(piece, both(id, strikes));
        say(`Changed ${changes.map((item) => item.where.toLowerCase()).join(" and ")}.`, () => put(before.piece, before.strikes));
      },
      makeRule: async ({ change, rule: text, preview }: Reading, scope: Rule["scope"], from: string, pieceId?: string) => {
        const before = current.current;
        const rule: Rule = { id: `rule-${Date.now()}`, text, scope, from: `You said: “${from.trim()}”`, learned: "Today", uses: 0 };
        const told = (count: number) => `Added to your House Style. ${count ? `${count} ${count === 1 ? "post" : "posts"} changed.` : "Nothing this week needed changing."}`;
        if (SAMPLE) {
          const touched: Applied[] = [];
          const pieces = before.pieces.map((piece) => {
            if (!inScope(scope, piece.platform) || (before.review[piece.id] ?? "waiting") !== "waiting") return piece;
            const applied = applyChange(piece, change);
            if (applied.changes.length) touched.push(applied);
            return applied.changes.length ? applied.piece : piece;
          });
          set({ pieces, strikes: { ...before.strikes, ...Object.fromEntries(touched.filter((item) => item.strikes.length).map((item) => [item.piece.id, both(item.piece.id, item.strikes)])) }, rules: [{ ...rule, uses: touched.length }, ...before.rules] });
          say(told(touched.length), () => set({ pieces: before.pieces, strikes: before.strikes, rules: before.rules }));
          return;
        }
        await Promise.all([...saving.current.keys()].map(settle));
        // The rewrite they just read is the one they get, not a second attempt at it.
        const seen = change.do === "rewrite" && pieceId && preview?.changes.length ? pieceId : undefined;
        if (seen) { set((old) => ({ pieces: old.pieces.map((item) => (item.id === seen ? preview!.piece : item)) })); await save(seen); }
        const { changed, missed } = await api.acceptRule(rule, change, seen);
        merge(changed);
        set({ rules: await api.rules() });
        say(missed ? "Added to your House Style. This week’s posts couldn’t follow it yet, so change them by hand." : told(changed.length + (seen ? 1 : 0)));
      },
      removeRule: (id: string) => {
        const before = current.current.rules;
        set({ rules: before.filter((rule) => rule.id !== id) });
        if (SAMPLE) { say("Rule removed.", () => set({ rules: before })); return; }
        api.retireRule(id).then(() => say("Rule removed.")).catch((error) => { set({ rules: before }); failed(error); });
      },
      revive: async (momentId: string) => {
        await api.revive(momentId);
        if (!SAMPLE) { await refresh(); return find(spareId(momentId))!; }
        const piece = SPARES[momentId];
        set((old) => (old.pieces.some((item) => item.id === piece.id) ? {} : { pieces: [...old.pieces, piece] }));
        return piece;
      },
      allow: (momentId: string, use: boolean) => {
        const before = current.current.moments;
        set((old) => ({ answered: [...new Set([...old.answered, momentId])], moments: old.moments.map((moment) => (moment.id === momentId ? { ...moment, ...(SAMPLE ? { freed: use } : { kind: use ? "story" : "private" }) } : moment)) }));
        api.privacy(momentId, !use).then(refresh).catch((error) => { set({ moments: before }); failed(error); });
      },
      crossOut: (traitId: string, crossed: boolean) => {
        const put = (value: boolean) => set((old) => ({ traits: old.traits?.map((trait) => (trait.id === traitId ? { ...trait, crossed: value } : trait)) ?? null }));
        put(crossed); api.crossTrait(traitId, crossed).catch((error) => { put(!crossed); failed(error); });
      },
      reset: () => { sessionStorage.removeItem(KEY); void load(true); },
    };
  }, [load]);

  // Closing the tab mid-sentence shouldn't lose the sentence.
  useEffect(() => {
    if (SAMPLE) return;
    const leave = () => { for (const id of saving.current.keys()) void actions.settle(id); };
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, [actions]);

  const value = useMemo<Store>(() => ({ ...state, ...actions, status, reload: () => void load() }), [state, actions, status, load]);
  return (
    <Context.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[4.75rem] z-50 flex justify-center px-4">
        {toast && (
          <div key={toast.id} className="rise on-dark pointer-events-auto flex max-w-lg items-center gap-4 rounded-2xl bg-ink px-5 py-3 text-paper shadow-xl">
            <span>{toast.message}</span>
            {toast.undo && <button className="min-h-11 shrink-0 font-bold text-sam underline underline-offset-4" onClick={() => { toast.undo?.(); setToast(null); }}>Undo</button>}
          </div>
        )}
      </div>
    </Context.Provider>
  );
}

export function useStore(): Store {
  const store = useContext(Context);
  if (!store) throw new Error("useStore needs StoreProvider");
  return store;
}

/** The spare post a moment turns into when it's brought back. */
export const spareId = (momentId: string) => (SAMPLE ? SPARES[momentId]?.id ?? "" : `${momentId}-spare`);
export const stateOf = (store: Pick<State, "review">, id: string): ReviewState => store.review[id] ?? "waiting";
export const accountFor = (accounts: Account[], platform: Platform) => accounts.find((account) => account.state !== "available" && (account.platform === platform || (platform === "shorts" && account.platform === "youtube")));
export const momentOf = (moments: Moment[], id: string | null) => moments.find((moment) => moment.id === id);
