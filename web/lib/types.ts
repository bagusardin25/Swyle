export type Platform = "tiktok" | "instagram" | "shorts" | "linkedin" | "x" | "newsletter" | "youtube";
export type TeammateId =
  | "mara" | "idris" | "juno" | "sam" | "vera" | "odette" | "nadia"
  | "kiki" | "lune" | "theo" | "priya" | "dex";

export type Word = { text: string; start: number; end: number };

/** Something worth using in the source video. Times are seconds in the source. */
export type Moment = {
  id: string;
  title: string;
  kind: "claim" | "demo" | "story" | "joke" | "tip" | "private";
  at: number;
  duration: number;
  said: string;
  /** Moments that must come first for this one to make sense. */
  needs: string[];
  shows: string;
  used: boolean;
  why: string;
  /** The moment on its own, and a picture of it. A private moment has neither. */
  clip?: string;
  still?: string;
  /** Private, but the creator said it may be used. Only the sample needs this. */
  freed?: boolean;
};

export type SourceVideo = { id: string; title: string; length: number; idea: string; stage: string; working: boolean; problem: string | null };
export type Trait = { id: string; trait: string; detail: string; quote: string; from: string; crossed: boolean };
export type TeamEvent = { at: number; by: TeammateId; kind: "found" | "decided" | "sent-back" | "fixed" | "asked" | "done"; text: string; momentId?: string; pieceId?: string };

export type Job = "reach" | "deepen" | "invite";

/** A piece of the source placed on a piece's own timeline. */
export type Cut = { momentId: string; start: number; end: number; words: Word[] };

export type StrangerRead = {
  version: number;
  heard: string;
  lostAt: number | null;
  promise: string;
  next: string;
  verdict: "lost" | "clear";
  fix?: { by: TeammateId; what: string };
};

export type Reason = { by: TeammateId; text: string; status: PatternStatus | "style" | "source"; momentId?: string };

type PieceBase = {
  id: string;
  day: string;
  time: string;
  platform: Platform;
  expert: TeammateId;
  job: Job;
  title: string;
  caption: string;
  hashtags: string[];
  audio?: string;
  reads: StrangerRead[];
  reasons: Reason[];
};

export type VideoPiece = PieceBase & {
  kind: "video";
  src: string;
  /** The same video with hook and captions burned in, ready to upload. */
  file: string;
  poster: string;
  duration: number;
  hook: string;
  cuts: Cut[];
  firstCut?: { src: string; poster?: string; duration: number; cuts: Cut[] };
};
export type Slide = { image?: string; /** The finished slide, ready to upload. */ file?: string; heading: string; body: string };
export type SlidesPiece = PieceBase & { kind: "slides"; slides: Slide[] };
export type TextPiece = PieceBase & { kind: "text"; posts: string[] };
export type Piece = VideoPiece | SlidesPiece | TextPiece;

export type ReviewState = "waiting" | "approved" | "sent";

export type Rule = {
  id: string;
  text: string;
  scope: Platform[] | "everywhere";
  from: string;
  learned: string;
  uses: number;
};

export type RuleCheck = { fits: number; clashes: { pieceTitle: string; platform: Platform; line: string }[] };

export type PatternStatus = "platform" | "proven" | "testing" | "dropped";
export type Pattern = { id: string; text: string; status: PatternStatus; evidence: string };

export type Account = {
  id: string;
  platform: Platform;
  handle: string;
  goal: string;
  learn: boolean;
  send: boolean;
  state: "connected" | "expired" | "available";
  reads: string;
  audience: string;
  patterns: Pattern[];
};

export type Result = {
  pieceId: string;
  accountId: string;
  title: string;
  source: "api" | "screenshot";
  /** Share of viewers still watching, one value per half second. */
  retention: number[];
  words: Word[];
  drop: { at: number; said: string; lesson: string };
  samGuess: number;
};
