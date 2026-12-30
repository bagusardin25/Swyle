import type { Platform, TeammateId } from "./types";

export type Teammate = {
  id: TeammateId;
  name: string;
  role: string;
  color: string;
  /** Text colour that reads on `color`. */
  on: string;
  /** Backdrop that lets the figure stand out. */
  stage: string;
  onStage: string;
  /** The thing on your desk this one is, and why. */
  thing: string;
  means: string;
  line: string;
  /** What it blurts out when you poke it. */
  quips: string[];
  fights: string;
  refuses: string;
};

const INK = "#17121c";
const PAPER = "#fffdf7";

export const TEAM: Record<TeammateId, Teammate> = {
  mara: { id: "mara", name: "Mara", role: "Reader", color: "#6c4df6", on: PAPER, stage: "#c3f0a8", onStage: INK, thing: "The headphones", means: "She hears what you didn’t quite say.", line: "I watch the whole thing before I say anything.", fights: "the full meaning of a moment", refuses: "to sum up a video she hasn't finished", quips: ["Say that bit again?", "Shh. Good part.", "I heard that pause."] },
  idris: { id: "idris", name: "Idris", role: "Showrunner", color: "#d1281e", on: PAPER, stage: "#ffd9c7", onStage: INK, thing: "The clapperboard", means: "One clap and it’s decided.", line: "Good idea. Not this week.", fights: "your time and your name", refuses: "to post just to fill a slot", quips: ["Clap. Decided.", "Next!", "Good. Keep it."] },
  juno: { id: "juno", name: "Juno", role: "Editor", color: "#ff6a1a", on: INK, stage: "#1c2b6b", onStage: PAPER, thing: "The scissors", means: "She eats the slow bits.", line: "If it isn't doing anything, it's gone.", fights: "every second earning its place", refuses: "a cut that changes what you meant", quips: ["Nom. Filler.", "Too long. Yum.", "Got any intros?"] },
  sam: { id: "sam", name: "Sam", role: "The stranger", color: "#ffc91f", on: INK, stage: "#ff7ab8", onStage: INK, thing: "The blank emoji", means: "He hasn’t felt anything yet. That’s your job.", line: "I don't know you. Start again.", fights: "himself, the viewer", refuses: "to pretend he gets it", quips: ["Oh! You’re fun.", "Wait, do that again.", "OK, I’m awake.", "Ha!"] },
  vera: { id: "vera", name: "Vera", role: "Source check", color: "#08794e", on: PAPER, stage: "#ffe07a", onStage: INK, thing: "The magnifying glass", means: "She finds the minute you really said it.", line: "Show me the minute you said that.", fights: "you being honest with your audience", refuses: "any claim without a timestamp", quips: ["Found you. 0:02.", "Hmm. It checks out.", "Is that a crumb?"] },
  odette: { id: "odette", name: "Odette", role: "Keeper of style", color: "#ff7ab8", on: INK, stage: "#08794e", onStage: PAPER, thing: "The thread", means: "One line through everything you make.", line: "You told us once. That's enough.", fights: "your voice", refuses: "rules that reach too far", quips: ["I remember you!", "Still you. Good.", "Pull gently!"] },
  nadia: { id: "nadia", name: "Nadia", role: "Analyst", color: "#2f5bff", on: PAPER, stage: "#ffb8a1", onStage: INK, thing: "The tape measure", means: "She checks before she believes.", line: "One viral video is not a pattern.", fights: "telling luck from proof", refuses: "to guess and call it data", quips: ["That’s 14 cm of poke.", "Do it twice more.", "Noted. Not proven."] },
  kiki: { id: "kiki", name: "Kiki", role: "TikTok", color: "#14b8b0", on: INK, stage: "#ffc91f", onStage: INK, thing: "The spring toy", means: "The first second has to jump.", line: "Start in the middle. They'll catch up.", fights: "the first second", refuses: "a warm-up", quips: ["Boing!", "Again! Again!", "No warm-up!"] },
  lune: { id: "lune", name: "Lune", role: "Instagram", color: "#c3a0ff", on: INK, stage: "#3b1e6e", onStage: PAPER, thing: "The night light", means: "The mood you’d send to someone.", line: "Who would they send this to?", fights: "something worth sending", refuses: "a pretty post with nothing in it", quips: ["That’s cosy.", "Send this to her.", "You’re glowing."] },
  theo: { id: "theo", name: "Theo", role: "YouTube", color: "#b3123b", on: PAPER, stage: "#9fe0d6", onStage: INK, thing: "The old television", means: "What the title promised is what’s on.", line: "Did we keep the promise in the title?", fights: "viewers leaving satisfied", refuses: "a hook the video can't pay for", quips: ["Stay tuned!", "Now showing: you.", "Worth the watch."] },
  priya: { id: "priya", name: "Priya", role: "LinkedIn & newsletter", color: "#7cc4ff", on: INK, stage: "#d1281e", onStage: PAPER, thing: "The morning coffee", means: "Something you can use before nine.", line: "What can they use tomorrow morning?", fights: "one useful idea, finished", refuses: "showing off", quips: ["Careful, hot!", "Useful AND warm.", "Morning!"] },
  dex: { id: "dex", name: "Dex", role: "X", color: "#b4e02b", on: INK, stage: "#2f5bff", onStage: PAPER, thing: "The speech bubble", means: "He’s happy once somebody answers.", line: "Which line will they argue with?", fights: "a sentence worth replying to", refuses: "threads that need the first post", quips: ["Hot take: hi.", "Reply to me!", "Go on, disagree."] },
};

export const TEAM_ORDER: TeammateId[] = ["mara", "idris", "juno", "sam", "vera", "odette", "nadia", "kiki", "lune", "theo", "priya", "dex"];

export const PLATFORM: Record<Platform, { name: string; expert: TeammateId; captionLimit: number; maxTags: number }> = {
  tiktok: { name: "TikTok", expert: "kiki", captionLimit: 2200, maxTags: 5 },
  instagram: { name: "Instagram", expert: "lune", captionLimit: 2200, maxTags: 5 },
  shorts: { name: "YouTube Shorts", expert: "theo", captionLimit: 100, maxTags: 3 },
  linkedin: { name: "LinkedIn", expert: "priya", captionLimit: 3000, maxTags: 3 },
  x: { name: "X", expert: "dex", captionLimit: 280, maxTags: 1 },
  youtube: { name: "YouTube", expert: "theo", captionLimit: 5000, maxTags: 3 },
  newsletter: { name: "Newsletter", expert: "priya", captionLimit: 5000, maxTags: 0 },
};

export const JOB: Record<"reach" | "deepen" | "invite", { name: string; about: string }> = {
  reach: { name: "Reach new people", about: "Stands alone. Result first. Never mentions the full video." },
  deepen: { name: "Go deeper", about: "Teaches one thing all the way through." },
  invite: { name: "Bring them to the video", about: "Opens a question the full video answers." },
};
