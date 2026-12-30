import cutLists from "./sample-cuts.json";
import lengths from "./sample-lengths.json";
import moments from "./sample-moments.json";
import timing from "./sample-timing.json";
import { timeWords } from "./cuts";
import type { Account, Cut, Moment, Piece, Result, Rule, TeamEvent, Trait } from "./types";

/** The made-up creator and week used until a real video comes in. Labelled as a sample in the app. */
type MomentKey = keyof typeof moments;

function cutsFor(name: keyof typeof cutLists): { cuts: Cut[]; duration: number } {
  let at = 0;
  const cuts = (cutLists[name] as MomentKey[]).map((key) => {
    const start = at;
    at = Math.round((at + lengths[key]) * 1000) / 1000;
    return { momentId: key, start, end: at, words: timing[key].words.map((word) => ({ text: word.text, start: start + 0.12 + word.start, end: start + 0.12 + word.end })) };
  });
  return { cuts, duration: at };
}
const video = (name: keyof typeof cutLists) => ({ src: `/media/${name}.mp4`, file: `/media/${name}-final.mp4`, poster: `/media/${name}.jpg`, ...cutsFor(name) });

export const VIDEO = { id: "sample", title: "Why your photos look flat", series: "One lamp, part 2", length: 860, creator: "Rani", words: 2140 };

const SEEN: Moment[] = [
  { id: "flat", title: "The flat photo", kind: "claim", at: 38, duration: lengths.flat, said: moments.flat.said, needs: [], shows: "Light from the front, no shadows", used: true, why: "The whole video hangs on this line." },
  { id: "setup", title: "What's on the table", kind: "tip", at: 130, duration: lengths.setup, said: moments.setup.said, needs: [], shows: "One lamp, an orange, a lemon, a grape", used: false, why: "It's a warm-up. Strangers left during it last month." },
  { id: "sweep", title: "The lamp moves", kind: "demo", at: 144, duration: lengths.sweep, said: moments.sweep.said, needs: [], shows: "The orange turns round as the lamp travels", used: true, why: "You can see the idea with the sound off." },
  { id: "rim", title: "Light from behind", kind: "demo", at: 302, duration: lengths.rim, said: moments.rim.said, needs: ["sweep"], shows: "A bright edge around dark fruit", used: false, why: "Lovely shot, second idea. This week is about one." },
  { id: "soft", title: "Bigger light, softer shadow", kind: "demo", at: 372, duration: lengths.soft, said: moments.soft.said, needs: ["sweep"], shows: "A hard shadow edge going soft", used: true, why: "Pays off the lamp demo." },
  { id: "passport", title: "The passport joke", kind: "joke", at: 520, duration: lengths.passport, said: moments.passport.said, needs: ["flat"], shows: "The same fruit on passport-photo white", used: true, why: "Funniest line in the video, once you know what flat light is." },
  { id: "ceiling", title: "Sad dinner light", kind: "tip", at: 655, duration: lengths.ceiling, said: moments.ceiling.said, needs: [], shows: "Light straight from above", used: true, why: "Anyone can do it tonight." },
  { id: "window", title: "Use a window", kind: "tip", at: 750, duration: lengths.window, said: moments.window.said, needs: [], shows: "Warm light from the side", used: true, why: "The version for people who own no lamp." },
  { id: "studio", title: "Your old studio", kind: "private", at: 785, duration: 34, said: "A story about a former boss.", needs: [], shows: "You, talking off the record", used: false, why: "You said “don't use this bit” right after it. It never left your private notes." },
];
export const MOMENTS: Moment[] = SEEN.map((moment) => (moment.kind === "private" ? moment : { ...moment, clip: `/media/src-${moment.id}.mp4`, still: `/media/src-${moment.id}.jpg` }));

const mon = video("mon");
const monFirst = video("mon-v1");
const thu = video("thu");
const thuFirst = video("thu-v1");
const sat = video("sat");

export const PIECES: Piece[] = [
  {
    id: "mon", day: "Mon", time: "18:30", platform: "tiktok", expert: "kiki", job: "reach", kind: "video", title: "Only the lamp moves", hook: "I only moved the lamp", ...mon,
    firstCut: monFirst,
    caption: "Same orange. Same camera. Try it with a desk lamp tonight.", hashtags: ["#phonephotography", "#lighting", "#fooddiary"], audio: "Your voice, no music. The demo is the sound.",
    reads: [
      { version: 1, heard: "Someone listing what's on their table?", lostAt: 1.4, promise: "Nothing yet.", next: "I'd scroll.", verdict: "lost", fix: { by: "juno", what: "Threw out the introduction. It opens with the lamp already moving, and the bigger light is the payoff." } },
      { version: 2, heard: "Moving a lamp makes a flat orange look round.", lostAt: null, promise: "Watch the orange. It did change.", next: "Try it on my desk.", verdict: "clear" },
    ],
    reasons: [
      { by: "mara", text: "The orange changes on screen, so it works with the sound off.", status: "source", momentId: "sweep" },
      { by: "kiki", text: "People decide to stay in the first moments, so the change starts on frame one.", status: "platform" },
      { by: "nadia", text: "Your last four clips that opened on the result kept people longer.", status: "proven" },
      { by: "odette", text: "You never open with “So, basically”. You told us on 2 December.", status: "style" },
    ],
  },
  {
    id: "tue", day: "Tue", time: "12:00", platform: "instagram", expert: "lune", job: "deepen", kind: "slides", title: "One orange, four lights",
    slides: [
      { image: "/media/still-flat.jpg", heading: "Same orange. Four lights.", body: "Nothing on this table moves except the lamp." },
      { image: "/media/still-sweep.jpg", heading: "From the side", body: "One half goes dark. Now it looks round." },
      { image: "/media/still-rim.jpg", heading: "From behind", body: "A bright edge pulls it off the background." },
      { image: "/media/still-soft.jpg", heading: "Bigger light", body: "The shadow's edge melts. Kinder on faces." },
      { image: "/media/still-ceiling.jpg", heading: "From above", body: "Why does dinner look sad? This is why." },
    ],
    caption: "Why do photos look flat? The light is standing next to the camera. Move it to the side and keep everything else.", hashtags: ["#lightingtips", "#stilllife", "#photobasics"],
    reads: [{ version: 1, heard: "A cheat sheet for where to put a lamp.", lostAt: null, promise: "Four lights. I counted four.", next: "Send it to my sister, she sells cakes.", verdict: "clear" }],
    reasons: [
      { by: "lune", text: "Sends to friends count a lot for reaching new people. This one has a friend in mind.", status: "platform" },
      { by: "nadia", text: "Testing this week: does a slide people can save beat a second video on Tuesday?", status: "testing" },
      { by: "vera", text: "Every slide is a frame from your video. Nothing was generated.", status: "source", momentId: "soft" },
    ],
  },
  {
    id: "wed", day: "Wed", time: "08:00", platform: "linkedin", expert: "priya", job: "deepen", kind: "text", title: "Change one thing at a time",
    posts: ["Do you know why your product photos look flat? It's rarely the camera.\n\nI put one orange on a table and moved a single lamp around it. Same camera, same settings. From the front it looked like a sticker. From the side it looked like something you could pick up.\n\nThe useful part isn't about photography. I only learned it because I changed one thing and kept the rest still.\n\nNext time a page, a pitch or a photo isn't working, resist fixing five things. Move the lamp."],
    caption: "", hashtags: ["#productphotography"],
    reads: [{ version: 1, heard: "A lesson about changing one thing at a time, told with an orange.", lostAt: null, promise: "Why photos look flat. It answered.", next: "Reshoot my product page.", verdict: "clear" }],
    reasons: [
      { by: "priya", text: "It gives a reader something to use, even if they never take a photo.", status: "platform" },
      { by: "vera", text: "“Same camera, same settings” is yours, at 2:24.", status: "source", momentId: "sweep" },
    ],
  },
  {
    id: "thu", day: "Thu", time: "17:00", platform: "shorts", expert: "theo", job: "invite", kind: "video", title: "The passport photo joke", hook: "Why passport photos look like that", ...thu,
    firstCut: thuFirst,
    caption: "Why your passport photo looks like that", hashtags: ["#photography"], audio: "Your voice only.",
    reads: [
      { version: 1, heard: "What about my passport photo? What's “that's why”?", lostAt: 0.6, promise: "An answer to something I never heard.", next: "I'd leave.", verdict: "lost", fix: { by: "juno", what: "Went back eight minutes, to 0:38, and put your line about flat light in front of the joke." } },
      { version: 2, heard: "Flat light makes things look flat. Passport photos use flat light. Ha.", lostAt: null, promise: "The camera isn't the problem. OK, so what is?", next: "Open the full video to see the fix.", verdict: "clear" },
    ],
    reasons: [
      { by: "mara", text: "The joke at 8:40 only works after the line at 0:38. They're eight minutes apart in your video.", status: "source", momentId: "passport" },
      { by: "theo", text: "It leaves one question open, and the full video answers it.", status: "platform" },
      { by: "idris", text: "Linked to the full video. This is the one post this week that asks for a click.", status: "source" },
    ],
  },
  {
    id: "fri", day: "Fri", time: "09:00", platform: "x", expert: "dex", job: "deepen", kind: "text", title: "Your camera is fine",
    posts: [
      "Your camera is fine. Your lamp is in the wrong place.",
      "Light next to the camera erases shadows. No shadows, no shape. That's the whole reason photos look flat.",
      "Move one lamp to the side of an orange and it turns from a circle into a ball. A window does it for free.",
    ],
    caption: "", hashtags: [],
    reads: [{ version: 1, heard: "Camera's fine, lamp's wrong. Each post works alone.", lostAt: null, promise: "Told me where to put it.", next: "Argue with the first line.", verdict: "clear" }],
    reasons: [
      { by: "dex", text: "Each post makes sense if it's the only one someone sees.", status: "platform" },
      { by: "odette", text: "Short, plain, no build-up. That's how you talk.", status: "style" },
    ],
  },
  {
    id: "sat", day: "Sat", time: "19:00", platform: "instagram", expert: "lune", job: "reach", kind: "video", title: "Turn off the ceiling light", hook: "Why your dinner looks sad", ...sat,
    caption: "Before you photograph dinner tonight: ceiling light off, plate next to a window. It's free!", hashtags: ["#foodphotography", "#homecooking"], audio: "Quiet kitchen sound under your voice, added in Instagram.",
    reads: [{ version: 1, heard: "Ceiling light off, sit by a window. Easy.", lostAt: null, promise: "Why my dinner looks sad. Rude, but yes.", next: "Send it to my flatmate.", verdict: "clear" }],
    reasons: [
      { by: "lune", text: "Saturday evening is when your followers cook and send each other food.", status: "proven" },
      { by: "sam", text: "I understood it the first time. Don't touch it.", status: "source", momentId: "ceiling" },
    ],
  },
  {
    id: "sun", day: "Sun", time: "10:00", platform: "newsletter", expert: "priya", job: "deepen", kind: "text", title: "The orange that taught me light",
    posts: ["Hi,\n\nThis week I spent an afternoon with one lamp, an orange, a lemon and a grape.\n\nI kept the camera still and walked the lamp around the table. In front, the fruit looked like clip art. At the side, the orange suddenly had weight. Behind it, just a thin bright edge.\n\nYou don't need a lamp to try this. Put a cup next to a window, take a photo, then turn the cup away from the glass and take another. Look at where the dark side falls.\n\nIf you try it, reply with your two photos. I'd love to see them.\n\nRani"],
    caption: "", hashtags: [],
    reads: [{ version: 1, heard: "A letter with one thing to try. I didn't need the video.", lostAt: null, promise: "An afternoon with an orange. Got it.", next: "Do the cup thing.", verdict: "clear" }],
    reasons: [
      { by: "priya", text: "Written for someone who won't watch the video at all.", status: "style" },
      { by: "vera", text: "The window tip is yours, at 12:30.", status: "source", momentId: "window" },
    ],
  },
  {
    id: "full", day: "Video", time: "Sun 16:00", platform: "youtube", expert: "theo", job: "deepen", kind: "text", title: "For the full video",
    posts: [
      "Why your photos look flat (it's not the camera)",
      "One lamp, three pieces of fruit, and the reason your photos look flat. I keep the camera still and move only the light.",
      "0:00 The flat photo\n2:10 What's on the table\n2:24 Moving the lamp\n5:02 Light from behind\n6:12 Bigger light, softer shadow\n8:40 About your passport\n10:55 Ceiling lights\n12:30 No lamp? Use a window",
    ],
    caption: "", hashtags: ["#photography"],
    reads: [{ version: 1, heard: "It's about light, not cameras. The title says so.", lostAt: null, promise: "Why photos look flat. The video spends 14 minutes on it.", next: "Skip to 2:24.", verdict: "clear" }],
    reasons: [
      { by: "theo", text: "The title promises one thing and the video keeps it.", status: "platform" },
      { by: "mara", text: "Chapters come from the moments in your video, not from a guess.", status: "source", momentId: "sweep" },
    ],
  },
];

/** Posts that exist only if the creator brings a moment back from the cutting room. */
export const SPARES: Record<string, Piece> = {
  rim: {
    id: "spare-rim", day: "Spare", time: "Any day", platform: "tiktok", expert: "kiki", job: "deepen", kind: "video", title: "A glowing edge", hook: "Put the lamp behind it", ...video("spare-rim"),
    caption: "The lamp goes behind. That's it.", hashtags: ["#lighting"], audio: "Your voice only.",
    reads: [{ version: 1, heard: "Lamp behind the thing, bright outline. Fine.", lostAt: null, promise: "A glowing edge. Saw it.", next: "Watch it again.", verdict: "clear" }],
    reasons: [{ by: "idris", text: "You brought it back. I put it in as a spare, so Monday still does its job.", status: "source", momentId: "rim" }],
  },
  setup: {
    id: "spare-setup", day: "Spare", time: "Any day", platform: "instagram", expert: "lune", job: "deepen", kind: "video", title: "What's on the table", hook: "One lamp, three bits of fruit", ...video("spare-setup"),
    caption: "One lamp, three bits of fruit, one afternoon.", hashtags: ["#behindthescenes"], audio: "Your voice only.",
    reads: [{ version: 1, heard: "They show the setup, then the lamp moves.", lostAt: 1.4, promise: "Slow start.", next: "Maybe stay.", verdict: "lost" }],
    reasons: [{ by: "sam", text: "I still think it starts slowly. It's your call.", status: "source", momentId: "setup" }],
  },
};

const past = (id: string, platform: Piece["platform"], title: string, text: string): Piece => ({ id, day: "", time: "", platform, expert: "priya", job: "deepen", title, caption: "", hashtags: [], reads: [], reasons: [], kind: "text", posts: [text] });
/** Older work the creator already said yes to. New rules are tried on it first. */
export const APPROVED_BEFORE: Piece[] = [
  past("p1", "linkedin", "What a grey card is for", "Do you still guess your white balance? I did for two years. A grey card costs less than lunch."),
  past("p2", "linkedin", "Shooting 40 products in a day", "What slows a product shoot down? Not the camera. Moving the table."),
  past("p3", "tiktok", "White plate, grey photo", "Your white plate isn't grey. Your phone is trying to be helpful."),
  past("p4", "instagram", "One lamp, part 1", "I bought one lamp. I haven't needed a second one."),
  past("p5", "shorts", "Tap the bright bit", "Tap the brightest part of the screen. Watch the sky come back."),
  past("p6", "x", "Tripods", "The best tripod is the one you don't leave at home. Mine is a pile of books."),
  past("p7", "newsletter", "Letters from the kitchen table", "I shot everything this month on the kitchen table. The light there is free and the coffee is close."),
];

export const RULES: Rule[] = [
  { id: "r1", text: "Never open with “So, basically” or a hello.", scope: "everywhere", from: "Said on 2 December: “I sound like I'm stalling.”", learned: "2 Dec", uses: 11 },
  { id: "r2", text: "Say bits, not pieces.", scope: "everywhere", from: "You changed it by hand in three captions.", learned: "9 Dec", uses: 4 },
  { id: "r3", text: "Name the object, not the genre. “An orange”, never “still life”.", scope: "everywhere", from: "Said on 9 December.", learned: "9 Dec", uses: 9 },
  { id: "r4", text: "Questions are fine as a first line.", scope: ["linkedin"], from: "You approved two in November.", learned: "18 Nov", uses: 2 },
  { id: "r5", text: "No sales talk about the class before Friday.", scope: ["instagram", "tiktok"], from: "Said on 16 December.", learned: "16 Dec", uses: 3 },
];

const HABITS: Omit<Trait, "crossed">[] = [
  { id: "s1", trait: "You start with the thing in front of you", detail: "Nine of your last twelve videos open on an object, not on you.", quote: "Your white plate isn't grey.", from: "White plate, grey photo" },
  { id: "s2", trait: "Short sentences, then one long one", detail: "Usually two short ones, then a longer one that explains them.", quote: "I bought one lamp. I haven't needed a second one.", from: "One lamp, part 1" },
  { id: "s3", trait: "You tease, but never the viewer's skill", detail: "The joke is always about the phone, the lamp or you.", quote: "Your phone is trying to be helpful.", from: "White plate, grey photo" },
  { id: "s4", trait: "You never say “hack” or “secret”", detail: "Not once in 31 videos.", quote: "The light there is free and the coffee is close.", from: "Newsletter, November" },
  { id: "s5", trait: "You end on something to try", detail: "Rarely a request to follow.", quote: "Tap the brightest part of the screen.", from: "Tap the bright bit" },
];

export const PORTRAIT: Trait[] = HABITS.map((habit) => ({ ...habit, crossed: false }));

export const ACCOUNTS: Account[] = [
  {
    id: "tt", platform: "tiktok", handle: "@rani.makes", goal: "People who have never heard of me", learn: true, send: true, state: "connected", reads: "Views, likes, comments and shares. TikTok doesn't share watch time.",
    audience: "Mostly new faces. They stay for something changing on screen and leave when you talk to camera first.",
    patterns: [
      { id: "tt1", text: "Opening on the result keeps people longer.", status: "proven", evidence: "4 of your last 5 clips" },
      { id: "tt2", text: "One-sentence captions get saved more.", status: "testing", evidence: "Monday's post, against two older ones" },
      { id: "tt3", text: "How long people watch matters more than your follower count.", status: "platform", evidence: "TikTok's own explanation of For You" },
      { id: "tt4", text: "Seven hashtags beat three.", status: "dropped", evidence: "No difference across 9 posts" },
    ],
  },
  {
    id: "ig", platform: "instagram", handle: "@rani.makes", goal: "Things people send to a friend", learn: true, send: true, state: "connected", reads: "Reach, saves, sends, and how many skip in the first 3 seconds.",
    audience: "Home cooks and small shops. They send you to each other on weekend evenings.",
    patterns: [
      { id: "ig1", text: "Food on Saturday evening gets sent twice as often.", status: "proven", evidence: "6 weekends in a row" },
      { id: "ig2", text: "Slides people can save beat a second video on Tuesday.", status: "testing", evidence: "This week's slides" },
      { id: "ig3", text: "Sends count heavily for reaching people who don't follow you.", status: "platform", evidence: "Said by the head of Instagram" },
    ],
  },
  {
    id: "yt", platform: "youtube", handle: "Rani Makes", goal: "People who will watch the long version", learn: true, send: true, state: "connected", reads: "Views, and the second-by-second curve of who is still watching.",
    audience: "They come for one answer and stay if they get it before the third minute.",
    patterns: [
      { id: "yt1", text: "You lose people while you introduce yourself.", status: "proven", evidence: "3 of 4 Shorts, same place each time" },
      { id: "yt2", text: "A Short should leave one question the video answers.", status: "testing", evidence: "Thursday's Short" },
      { id: "yt3", text: "Viewers being satisfied matters, not only watch time.", status: "platform", evidence: "YouTube's creator help pages" },
    ],
  },
  {
    id: "li", platform: "linkedin", handle: "Rani", goal: "Small shops who need product photos", learn: true, send: false, state: "expired", reads: "Nothing automatically. You can send a screenshot.",
    audience: "Shop owners. They comment when the lesson isn't only about photos.",
    patterns: [
      { id: "li1", text: "Opening with a question works for you here.", status: "proven", evidence: "Both posts you approved in November" },
      { id: "li2", text: "Posts that teach something reach further than announcements.", status: "platform", evidence: "LinkedIn's engineering blog" },
    ],
  },
  { id: "x", platform: "x", handle: "", goal: "", learn: false, send: false, state: "available", reads: "Views, replies and likes on your own posts.", audience: "", patterns: [] },
];

const lastWords = timeWords("Hi everyone, it's Rani again, so today we're looking at plates. Your white plate isn't grey. Your phone is trying to be helpful. Tap the plate, then drag the little sun up. There. White.", 0, 22);
const curve = (length: number, points: [number, number][]) => Array.from({ length: length * 2 + 1 }, (_, index) => {
  const t = index / 2;
  const next = points.findIndex(([at]) => at >= t);
  if (next <= 0) return points[Math.max(0, next)][1];
  const [a, from] = points[next - 1], [b, to] = points[next];
  return from + (to - from) * ((t - a) / (b - a));
});
export const RESULTS: Result[] = [
  { pieceId: "w1", accountId: "yt", title: "White plate, grey photo", source: "api", retention: curve(22, [[0, 1], [1, 0.95], [2, 0.8], [4, 0.55], [6.5, 0.47], [9, 0.46], [14, 0.43], [18, 0.41], [22, 0.38]]), words: lastWords, drop: { at: 2.6, said: "Hi everyone, it's Rani again", lesson: "More than half left while you said hello. Most of the people who stayed for the plate watched to the end." }, samGuess: 3.2 },
  { pieceId: "w2", accountId: "ig", title: "Tap the bright bit", source: "api", retention: curve(12, [[0, 1], [1, 0.97], [3, 0.88], [6, 0.8], [9, 0.74], [12, 0.69]]), words: timeWords("Tap the brightest part of the screen. Watch the sky come back. Now do it with a face.", 0, 12), drop: { at: 6.4, said: "Now do it with a face", lesson: "No hello, and seven in ten stayed to the end." }, samGuess: 7.5 },
];
export const MONDAY_NOTE = "Three of your last four clips lost people while you introduced yourself. This week every clip starts on the lamp. I kept one hello for next week, so we know it's the hello and not the weather.";

/** The recorded run behind the sample week, in seconds from the start. */
export const RUN: TeamEvent[] = [
  { at: 0.6, by: "mara", kind: "decided", text: "Watching all 14 minutes first. Nobody cuts until I'm done." },
  { at: 2, by: "mara", kind: "found", text: "The flat photo. This is the promise.", momentId: "flat" },
  { at: 3, by: "mara", kind: "found", text: "The table. A warm-up, no news in it.", momentId: "setup" },
  { at: 4, by: "mara", kind: "found", text: "The lamp moves. Works with the sound off.", momentId: "sweep" },
  { at: 5, by: "mara", kind: "found", text: "Light from behind.", momentId: "rim" },
  { at: 6, by: "mara", kind: "found", text: "Shadow goes soft.", momentId: "soft" },
  { at: 7, by: "mara", kind: "found", text: "The passport joke. It needs the line from 0:38 or it isn't funny.", momentId: "passport" },
  { at: 8, by: "mara", kind: "found", text: "Ceiling light, sad dinner.", momentId: "ceiling" },
  { at: 9, by: "mara", kind: "found", text: "The window version.", momentId: "window" },
  { at: 10, by: "mara", kind: "asked", text: "At 13:05 you talk about your old boss, then say “don't use this bit”. I've kept it out. Right?", momentId: "studio" },
  { at: 11.5, by: "idris", kind: "decided", text: "One idea this week: move the light. The glowing edge is a second idea. Cutting room.", momentId: "rim" },
  { at: 13, by: "juno", kind: "decided", text: "First cut of the passport joke is ready.", pieceId: "thu", momentId: "passport" },
  { at: 14.5, by: "sam", kind: "sent-back", text: "What about my passport? “That's why” what?", pieceId: "thu" },
  { at: 16.5, by: "juno", kind: "fixed", text: "Went back to 0:38 and put the flat-light line in front.", pieceId: "thu", momentId: "flat" },
  { at: 18, by: "sam", kind: "done", text: "Oh. Flat light, flat face. OK, that's funny.", pieceId: "thu" },
  { at: 19.5, by: "kiki", kind: "decided", text: "Monday starts with the lamp already moving. No table tour.", pieceId: "mon", momentId: "sweep" },
  { at: 21, by: "vera", kind: "sent-back", text: "The post said “professional results”. You never said that. It's gone.", pieceId: "wed" },
  { at: 22.5, by: "odette", kind: "fixed", text: "“Pieces of fruit” is now “bits of fruit”. You always say bits.", pieceId: "mon" },
  { at: 24, by: "nadia", kind: "decided", text: "Testing one thing: do slides beat a second video on Tuesday?", pieceId: "tue" },
  { at: 25.5, by: "idris", kind: "done", text: "The week is ready. Watch Thursday first." },
];
export const RUN_LENGTH = 26;
