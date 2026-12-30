# Swyle

**Give it one video. Get back a week of finished posts, from a team that remembers how you work.**

> In active development. See [Status](#status) for what works today and what doesn't yet.

## What it does

A solo creator drops in one long video. A team of agents understands the whole story, plans the week, and makes finished pieces for TikTok, Instagram, YouTube Shorts, LinkedIn, X and a newsletter. Every piece is shown to a viewer agent that knows nothing about the video, and fixed until it makes sense on its own.

## Built on Minds

Every creator has their own [Mind](https://hellominds.ai). It's the showrunner: it knows how they like to work, and it decides which moments of a new video get posted, what each post is for, and in what order.

- **It learns once.** Accept a rule, approve a post, or learn something from an account, and the Mind keeps it for the next video.
- **It never misses anything.** Every change is written down first and passed on until the Mind confirms it, so a Mind that was off catches up.
- **It forgets when told.** Remove a rule or an account's lessons and they're gone here at once. The Mind is asked to let go until it says it has.
- **It only hears what it needs.** It gets the public moments, the rules and the lessons. Moments marked private are never sent to it, and the agents who write and cut never see those words either.

If the Mind can't be reached or is out of cognition, Claude plans the week and the creator is told so.

## How it works

| Step | Who |
|---|---|
| Listen to the video, find the moments | whisper.cpp and Claude |
| Decide the week | the creator's Mind |
| Cut, frame, caption | Rust and FFmpeg, directed by Claude |
| Show it to a stranger with no context, and fix what they don't get | Claude, with no memory at all |
| Check every claim against the video, apply the creator's rules | Claude and code |

## Status

| | |
|---|---|
| **Works today** | Upload a video, transcription, the week plan, vertical cuts with captions, slides, posts, the stranger test, source checks, corrections that become rules, and the post kit |
| **Built, not yet proven live** | The Mind integration passes its tests against a stand-in. It hasn't run with a real Mind yet |
| **Not built yet** | Signing in to social accounts, posting for you, importing from a link, reading results from a screenshot |
| **One creator per server** | There are no user accounts yet, so keep the server on your own machine |

## What is real and what is sample data

The creator, her week, the account numbers and the results are a made-up sample, and the app says so. The footage was rendered for this project and the voice is synthetic. Cutting words, corrections, House Style checks, captions and slide export run for real in the browser.

## Run locally

The web app runs on sample data without any keys.

```bash
cd web
pnpm install
pnpm dev
```

Open http://localhost:3100.

The server is written in Rust (1.94 or newer) and lives in `server/`. It needs Postgres 15 or newer, FFmpeg, a [whisper.cpp model](https://huggingface.co/ggerganov/whisper.cpp) and a Claude API key. Building whisper.cpp takes CMake, a C++ compiler and libclang.

> The briefs that give each agent its character (`server/agents/*.md`) aren't published. They are compiled into the server, so it doesn't build from a fresh clone without them.

```bash
cp .env.example .env   # fill it in
cd server
cargo run
```

To connect a Mind, create a Builder API key in the [Builder console](https://build.hellominds.ai/console), set `MINDS_BUILDER_API_KEY` in `.env`, and pick a Mind:

```bash
cargo run -- mind list    # copy an id into MINDS_MIND_ID
cargo run -- mind check   # is it awake, and what does it have left?
cargo run -- mind prove   # teach it something, ask for it elsewhere, have it forget
```

To make the web app talk to the server, create `web/.env.development.local`:

```bash
NEXT_PUBLIC_USE_MOCK=false
BACKEND_ORIGIN=http://127.0.0.1:8787
NEXT_PUBLIC_UPLOAD_ORIGIN=http://127.0.0.1:8787
```

## Tests

```bash
cd web && pnpm typecheck && pnpm test
cd server && cargo test
```

They run without any keys. Set `TEST_DATABASE_URL` and `FFMPEG_PATH` to include the full working day, which cuts and renders real video. Without both, that test skips itself and still passes.

**Use an empty database for `TEST_DATABASE_URL`.** The test erases everything in it.
