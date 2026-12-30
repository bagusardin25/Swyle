//! The working day: one video in, a week out. Each stage is saved when it's done, so a dropped
//! connection costs one step and not the whole run.

use std::{collections::{HashMap, HashSet}, path::PathBuf, sync::{Arc, Mutex}, time::Instant};

use anyhow::{Context, Result, bail};
use futures::future::join_all;
use tokio::sync::{Semaphore, broadcast};

use crate::{brain::{Answer, Brain, Part, Spent}, cuts, media::{captions, ffmpeg::{Ffmpeg, Rendered}, slides, speech::{Heard, Listener}}, mind::{FOUNDING, Mind, Trouble}, rules::{self, Change, RuleCheck}, store::{Decision, Store, StoredPiece, Trait, Video}, team::{self, Landed, Again, Brief, Format, Plan, Post}, types::*};

/// How many times a video may go back to Juno before it's dropped.
const TRIES: u32 = 3;

#[derive(Clone, Debug)]
pub enum News { Said(i64, TeamEvent), Listening(Listening), Done, Stopped(String) }

/// How far Mara is through a recording, and the seconds she probably still needs.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize)]
pub struct Listening { pub share: f64, pub left: Option<f64> }
impl Listening {
    fn after(share: f64, spent: f64) -> Self { Self { share, left: (share >= 0.04).then(|| spent * (1.0 - share) / share) } }
}

pub struct Studio {
    pub store: Store,
    pub mind: Mind,
    pub ffmpeg: Ffmpeg,
    pub slides: slides::Studio,
    pub data: PathBuf,
    pub fonts: PathBuf,
    brain: Option<Brain>,
    ears: Option<Arc<dyn Listener>>,
    feed: broadcast::Sender<(String, News)>,
    /// One upload is re-cut at a time, so two quick changes can't write the same file.
    cutting: tokio::sync::Mutex<()>,
    /// Recordings being listened to right now, for anyone who opens the page halfway.
    listening: Mutex<HashMap<String, Listening>>,
    /// One round of news to the Mind at a time.
    telling: tokio::sync::Mutex<()>,
    /// Things on their way to the Mind. Nobody waits for them.
    sending: Mutex<Vec<tokio::task::JoinHandle<()>>>,
}

/// A cut that has been accepted, before its files exist.
struct Edit { hook: String, timeline: Vec<Cut>, first: Option<Vec<Cut>> }

/// One run over one video: the clock the events are timed by.
struct Shift<'a> { studio: &'a Studio, video: String, began: Instant, offset: f64 }

impl Shift<'_> {
    async fn say(&self, by: Mate, kind: EventKind, text: &str, moment: Option<&str>, piece: Option<&str>) -> Result<()> {
        let event = TeamEvent { at: self.offset + self.began.elapsed().as_secs_f64(), by, kind, text: team::shorten(text, 160), moment_id: moment.map(str::to_owned), piece_id: piece.map(str::to_owned) };
        let id = self.studio.store.say(&self.video, &event).await?;
        self.studio.feed.send((self.video.clone(), News::Said(id, event))).ok();
        Ok(())
    }
    /// Keeps a decision and its reason. The week doesn't stop if that fails.
    async fn note<T>(&self, who: Mate, key: &str, asked: String, answer: &Answer<T>, said: String, why: String, steps: Vec<String>) {
        let decision = Decision { who, key: key.to_owned(), asked, answered: said, why, steps, spent: answer.spent, model: answer.model.clone() };
        if let Err(error) = self.studio.store.decided(&self.video, &decision).await { tracing::warn!(%who, key, "decision not kept: {error:#}"); }
    }
}

impl Studio {
    #[allow(clippy::too_many_arguments)]
    pub fn new(store: Store, mind: Mind, ffmpeg: Ffmpeg, slides: slides::Studio, data: PathBuf, fonts: PathBuf, brain: Option<Brain>, ears: Option<Arc<dyn Listener>>) -> Self {
        Self { store, mind, ffmpeg, slides, data, fonts, brain, ears, feed: broadcast::channel(512).0, cutting: tokio::sync::Mutex::new(()), listening: Mutex::default(), telling: tokio::sync::Mutex::new(()), sending: Mutex::default() }
    }
    pub fn feed(&self) -> broadcast::Receiver<(String, News)> { self.feed.subscribe() }
    pub fn brain(&self) -> Result<&Brain> { self.brain.as_ref().context("Claude isn't connected yet. Add ANTHROPIC_API_KEY to .env and restart the server.") }
    pub fn spent_by(&self) -> Vec<(String, Mate, Spent)> { self.brain.as_ref().map(Brain::each).unwrap_or_default() }
    pub fn spent(&self) -> Spent { self.brain.as_ref().map(Brain::total).unwrap_or_default() }
    fn later(&self, work: impl Future<Output = ()> + Send + 'static) {
        let mut sending = self.sending.lock().unwrap();
        sending.retain(|task| !task.is_finished());
        sending.push(tokio::spawn(work));
    }
    /// Lets the Mind know what changed, without holding anyone up. What doesn't get through stays on the list.
    pub fn send_word(self: &Arc<Self>) {
        if !self.mind.is_on() { return; }
        let studio = self.clone();
        self.later(async move { studio.tell().await.ok(); });
    }
    /// Tells the Mind everything it hasn't heard yet.
    pub async fn tell(&self) -> Result<(), Trouble> {
        const AT_ONCE: i64 = 25;
        let _turn = self.telling.lock().await;
        loop {
            let away = |error: anyhow::Error| Trouble::Away(format!("{error:#}"));
            let notes = self.store.news(AT_ONCE).await.map_err(away)?;
            if notes.is_empty() { return Ok(()); }
            let done = self.mind.tell(&notes).await.inspect_err(|trouble| tracing::warn!(waiting = notes.len(), detail = trouble.detail(), "the Mind wasn't told: {trouble}"))?;
            for note in notes.iter().filter(|note| done.contains(&note.key)) { self.store.told(note).await.map_err(away)?; }
            // Whatever it skipped gets another chance next time, not another message now.
            if done.len() < notes.len() { tracing::warn!(skipped = notes.len() - done.len(), "the Mind left some of it for later"); return Ok(()); }
        }
    }
    /// What a Mind needs to know before it can run a week. Saying it again on every start costs nothing,
    /// and brings a new Mind up to date with everything the creator taught us before.
    pub async fn introduce(self: &Arc<Self>) -> Result<()> {
        if !self.mind.is_on() { return Ok(()); }
        for (key, text) in FOUNDING { self.store.remember(key, text).await?; }
        for rule in self.store.rules().await? { let (key, text) = taught(&rule); self.store.remember(&key, &text).await?; }
        for account in self.store.accounts().await? { for pattern in &account.patterns { let (key, text) = noticed(&account, pattern); self.store.remember(&key, &text).await?; } }
        self.send_word();
        Ok(())
    }
    /// Waits until everything is on its way.
    pub async fn remembered(&self) {
        loop {
            let tasks: Vec<_> = std::mem::take(&mut *self.sending.lock().unwrap());
            if tasks.is_empty() { return; }
            join_all(tasks).await;
        }
    }
    pub fn listening(&self, video: &str) -> Option<Listening> { self.listening.lock().unwrap().get(video).copied() }
    pub fn can_hear(&self) -> bool { self.ears.is_some() }
    fn folder(&self, video: &str) -> PathBuf { self.data.join("media").join(video) }
    fn link(video: &str, file: &str) -> String { format!("/api/media/{video}/{file}") }

    /// Starts or picks up work on a video. Returns at once; the feed tells the rest.
    pub async fn start(self: &Arc<Self>, video: &str) -> Result<bool> {
        if !self.store.claim_video(video).await? { return Ok(false); }
        let (studio, video) = (self.clone(), video.to_owned());
        tokio::spawn(async move {
            // Run apart, so even a crash ends with an answer instead of a page that waits forever.
            let result = { let (studio, video) = (studio.clone(), video.clone()); tokio::spawn(async move { studio.work(&video).await }).await }.unwrap_or_else(|crash| { tracing::error!(video, "crashed: {crash}"); Err(anyhow::anyhow!("Something broke on our side. Everything up to here is saved.")) });
            studio.listening.lock().unwrap().remove(&video);
            let problem = result.as_ref().err().map(|error| { tracing::error!(video, "stopped: {error:#}"); error.to_string() });
            if let Err(error) = studio.store.release_video(&video, problem.as_deref()).await { tracing::error!(video, "couldn't save the outcome: {error:#}"); }
            studio.feed.send((video, problem.map_or(News::Done, News::Stopped))).ok();
        });
        Ok(true)
    }

    async fn work(self: &Arc<Self>, id: &str) -> Result<()> {
        let offset = self.store.said(id).await?.last().map_or(0.0, |(_, event)| event.at + 0.1);
        let shift = Shift { studio: self, video: id.to_owned(), began: Instant::now(), offset };
        let mut video = self.store.video(id).await?.context("That video is gone")?;
        tokio::fs::create_dir_all(self.folder(id)).await?;
        if video.stage == "received" { self.hear(&shift, &video).await?; video = self.store.video(id).await?.context("That video is gone")?; }
        let lines = cuts::lines(&video.words);
        if video.stage == "heard" { self.map(&shift, &video, &lines).await?; video = self.store.video(id).await?.context("That video is gone")?; }
        let moments: Vec<Moment> = self.store.moments(id).await?.into_iter().map(|(moment, _)| moment).collect();
        if video.stage == "mapped" { self.plan(&shift, &video, &moments).await?; video = self.store.video(id).await?.context("That video is gone")?; }
        if video.stage == "planned" { self.make(&shift, &video, &lines, &moments).await?; }
        Ok(())
    }

    async fn hear(self: &Arc<Self>, shift: &Shift<'_>, video: &Video) -> Result<()> {
        shift.say(Mate::Mara, EventKind::Decided, "Watching the whole thing first. Nobody cuts until I'm done.", None, None).await?;
        let path = PathBuf::from(&video.path);
        let probe = self.ffmpeg.probe(&path).await?;
        if !probe.sound { bail!("This video has no sound, so there's nothing for the team to work from"); }
        let ears = self.ears.clone().context("Speech recognition isn't set up. Add WHISPER_MODEL to .env and restart the server.")?;
        let (sound, scenes) = tokio::try_join!(self.ffmpeg.sound(&path), self.ffmpeg.scenes(&path))?;
        let heard: Heard = {
            let (studio, id, began) = (self.clone(), video.id.clone(), Instant::now());
            Arc::new(move |share| {
                let now = Listening::after(share, began.elapsed().as_secs_f64());
                studio.listening.lock().unwrap().insert(id.clone(), now);
                studio.feed.send((id.clone(), News::Listening(now))).ok();
            })
        };
        heard(0.0);
        let words = tokio::task::spawn_blocking(move || ears.listen(&sound, heard)).await;
        self.listening.lock().unwrap().remove(&video.id);
        let words = words??;
        if words.len() < 20 { bail!("We could only make out a few words. Is someone talking in this video?"); }
        self.store.heard(&video.id, probe.duration, probe.sound, &words, &scenes).await?;
        Ok(())
    }

    /// Pictures at every scene change and at a steady beat, never two close together.
    fn picture_times(duration: f64, scenes: &[f64]) -> Vec<f64> {
        const MOST: usize = 20;
        let beat = (duration / 12.0).max(3.0);
        let mut times: Vec<f64> = (0..).map(|i| beat * (f64::from(i) + 0.5)).take_while(|t| *t < duration).chain(scenes.iter().map(|t| t + 0.6)).filter(|t| *t < duration - 0.2).collect();
        times.sort_by(f64::total_cmp);
        times.dedup_by(|b, a| *b - *a < 2.5);
        if times.len() > MOST { let step = times.len() as f64 / MOST as f64; times = (0..MOST).map(|i| times[(i as f64 * step) as usize]).collect(); }
        times
    }

    async fn map(&self, shift: &Shift<'_>, video: &Video, lines: &[Line]) -> Result<()> {
        let path = PathBuf::from(&video.path);
        let wanted: Vec<_> = Self::picture_times(video.duration, &video.scenes).into_iter().map(|at| { let path = &path; async move { self.ffmpeg.frame(path, at, 640).await.ok().map(|jpeg| (at, jpeg)) } }).collect();
        let pictures = join_all(wanted).await.into_iter().flatten().collect();
        let opening: String = lines.iter().take(12).map(|line| line.text.as_str()).collect::<Vec<_>>().join(" ");
        let before = self.store.earlier(&video.id, &opening, 5).await.unwrap_or_else(|error| { tracing::warn!("archive not searched: {error:#}"); Vec::new() });
        let answer = team::map(self.brain()?, lines, pictures, &video.note, &before).await?;
        let map = &answer.value;
        let name = |index: usize| format!("{}-m{}", video.id, index + 1);
        let moments: Vec<(Moment, f64)> = map.moments.iter().enumerate().map(|(index, found)| {
            let (first, last) = (&lines[found.from_line], &lines[found.to_line]);
            let span = cuts::breathe(&video.words, first.first, last.last, video.duration);
            (Moment { id: name(index), title: found.title.clone(), kind: found.kind, at: span.start, duration: span.end - span.start, said: lines[found.from_line..=found.to_line].iter().map(|line| line.text.as_str()).collect::<Vec<_>>().join(" "), needs: found.needs.iter().map(|need| name(*need)).collect(), shows: found.shows.clone(), used: false, why: found.why.clone(), lines: (found.from_line, found.to_line), clip: None, still: None }, found.focus)
        }).collect();
        let folder = self.folder(&video.id);
        let excerpts: Vec<_> = moments.iter().filter(|(moment, _)| moment.kind != MomentKind::Private).map(|(moment, _)| {
            let (clip, still, path) = (folder.join(format!("{}.mp4", moment.id)), folder.join(format!("{}.jpg", moment.id)), &path);
            async move { self.ffmpeg.excerpt(path, moment.at, moment.at + moment.duration, &clip, &still).await }
        }).collect();
        for done in join_all(excerpts).await { done?; }
        self.store.mapped(&video.id, &map.title, &map.promise, &moments).await?;
        for ((moment, _), found) in moments.iter().zip(&map.moments) {
            let (kind, text) = if moment.kind == MomentKind::Private { (EventKind::Asked, format!("At {} {} I've kept it out. Right?", team::clock(moment.at), found.say)) } else { (EventKind::Found, found.say.clone()) };
            shift.say(Mate::Mara, kind, &text, Some(&moment.id), None).await?;
        }
        shift.note(Mate::Mara, "map", format!("Map “{}”", video.source_name), &answer, map.moments.iter().map(|m| m.title.as_str()).collect::<Vec<_>>().join(", "), map.promise.clone(), vec!["Watch it to the end".into(), "Mark what each moment needs".into()]).await;
        Ok(())
    }

    async fn plan(&self, shift: &Shift<'_>, video: &Video, moments: &[Moment]) -> Result<()> {
        let hooks: Vec<String> = self.store.approved(None).await?.iter().take(12).filter_map(|piece| match &piece.body { Body::Video { hook, .. } => Some(hook.clone()), Body::Text { posts } => posts.first().map(|p| team::shorten(p, 80)), Body::Slides { slides } => slides.first().map(|s| s.heading.clone()) }).collect();
        let answer = self.decide(shift, video, moments, &hooks).await?;
        let plan = &answer.value;
        let used: Vec<String> = plan.posts.iter().flat_map(|post| post.moments.clone()).collect::<HashSet<_>>().into_iter().collect();
        let left: Vec<_> = plan.left_out.iter().map(|l| (l.moment.clone(), l.why.clone())).collect();
        self.store.planned(&video.id, &plan.idea, &serde_json::to_value(plan)?, &used, &left).await?;
        shift.say(Mate::Idris, EventKind::Decided, &plan.say, None, None).await?;
        if let Some(out) = plan.left_out.first() { shift.say(Mate::Idris, EventKind::Decided, &format!("{} Cutting room.", out.why), Some(&out.moment), None).await?; }
        shift.note(Mate::Idris, "plan", format!("Plan a week from “{}”", video.title), &answer, plan.posts.iter().map(|p| format!("{} {}: {}", p.day, p.platform.label(), p.title)).collect::<Vec<_>>().join("\n"), plan.idea.clone(), plan.posts.iter().take(4).map(|p| p.why.clone()).collect()).await;
        Ok(())
    }

    /// The creator's Mind chooses the week. Claude steps in when it can't, and the creator hears about it.
    async fn decide(&self, shift: &Shift<'_>, video: &Video, moments: &[Moment], hooks: &[String]) -> Result<Answer<Plan>> {
        let accounts = self.store.accounts().await?;
        if self.mind.is_on() {
            shift.say(Mate::Idris, EventKind::Decided, "Asking your Mind first. It knows how you like to work.", None, None).await?;
            let rules = self.store.rules().await?;
            // It should plan with what it was taught since the last video. If that doesn't reach it, a plan won't either.
            let week = match self.tell().await { Ok(()) => self.mind.week(&video.title, &video.promise, moments, &accounts, &video.note, hooks, &rules).await, Err(trouble) => Err(trouble) };
            match week {
                Ok(week) => {
                    for line in week.remembered.iter().take(2) { shift.say(Mate::Idris, EventKind::Found, &format!("From your Mind: {line}"), None, None).await?; }
                    return Ok(Answer { value: week.plan, spent: Spent::default(), model: "minds".into() });
                }
                Err(trouble) => {
                    tracing::warn!(video = video.id, detail = trouble.detail(), "planned without the Mind: {trouble}");
                    shift.say(Mate::Idris, EventKind::Decided, &format!("{trouble}, so I planned this week from the video and your rules."), None, None).await?;
                }
            }
        }
        team::plan(self.brain()?, &video.title, &video.promise, moments, &accounts, &video.note, hooks).await
    }

    async fn make(&self, shift: &Shift<'_>, video: &Video, lines: &[Line], moments: &[Moment]) -> Result<()> {
        let plan: Plan = serde_json::from_value(video.plan.clone().context("The plan is missing")?)?;
        let have: HashSet<String> = self.store.pieces(&video.id).await?.into_iter().map(|p| p.piece.id).collect();
        let full = Post { day: "Video".into(), time: "Anytime".into(), platform: Platform::Youtube, job: Job::Deepen, format: Format::Text, title: "For the full video".into(), moments: moments.iter().filter(|m| m.kind != MomentKind::Private).map(|m| m.id.clone()).collect(), idea: video.promise.clone(), why: String::new(), say: String::new() };
        let posts: Vec<(usize, &Post)> = plan.posts.iter().chain([&full]).enumerate().filter(|(i, _)| !have.contains(&format!("{}-p{}", video.id, i + 1))).collect();
        let desks = Semaphore::new(6);
        let jobs: Vec<_> = posts.into_iter().map(|(i, post)| { let desks = &desks; async move { let _desk = desks.acquire().await?; self.make_one(shift, video, lines, moments, i, post).await } }).collect();
        let made: Vec<Result<bool>> = join_all(jobs).await;
        // One post that fails shouldn't take the others with it. If any did, the run can be picked up again.
        let failed: Vec<_> = made.iter().filter_map(|m| m.as_ref().err()).collect();
        for error in &failed { tracing::error!("a post failed: {error:#}"); }
        if let Some(first) = failed.first() { bail!("{} of {} posts didn't get finished: {first}", failed.len(), made.len()); }
        let pieces = self.store.pieces(&video.id).await?;
        // A moment only counts as used if the post it was planned for is really there.
        let stands = |index: usize| pieces.iter().any(|p| p.piece.id == format!("{}-p{}", video.id, index + 1));
        let kept: HashSet<&String> = plan.posts.iter().enumerate().filter(|(i, _)| stands(*i)).flat_map(|(_, post)| &post.moments).collect();
        let dropped: Vec<String> = plan.posts.iter().flat_map(|post| &post.moments).filter(|m| !kept.contains(m)).cloned().collect::<HashSet<_>>().into_iter().collect();
        self.store.unused(&video.id, &dropped).await?;
        self.store.ready(&video.id).await?;
        let best = pieces.iter().find(|p| p.piece.reads.len() > 1).or(pieces.first());
        shift.say(Mate::Idris, EventKind::Done, &best.map_or("The week is ready.".into(), |p| format!("The week is ready. Watch {} first.", long_day(&p.piece.day))), None, best.map(|p| p.piece.id.as_str())).await?;
        Ok(())
    }

    async fn voice(&self) -> Result<String> { Ok(self.store.traits().await?.iter().filter(|t| !t.crossed).map(|t| format!("- {}. {}", t.r#trait, t.detail)).collect::<Vec<_>>().join("\n")) }

    async fn make_one(&self, shift: &Shift<'_>, video: &Video, lines: &[Line], moments: &[Moment], index: usize, post: &Post) -> Result<bool> {
        let id = format!("{}-p{}", video.id, index + 1);
        let expert = post.platform.expert();
        let rules = self.store.rules().await?;
        let accounts = self.store.accounts().await?;
        let account = accounts.iter().find(|a| a.learn && a.state == "connected" && (a.platform == post.platform || (post.platform == Platform::Shorts && a.platform == Platform::Youtube)));
        let mut piece = Piece { id: id.clone(), day: post.day.clone(), time: post.time.clone(), platform: post.platform, expert, job: post.job, title: post.title.clone(), caption: String::new(), hashtags: vec![], audio: None, reads: vec![], reasons: vec![], body: Body::Text { posts: vec![] } };
        let (mut spoken, mut edit) = (None, None);
        if post.format == Format::Video {
            let Some((made, reads, why)) = self.cut(shift, video, lines, moments, &id, post, &rules).await? else { return Ok(false) };
            (piece.body, piece.reads) = (Self::body(video, &id, &made), reads);
            spoken = Some(body_words(&piece.body));
            edit = Some(made);
            piece.reasons.push(Reason { by: Mate::Juno, text: why, status: "source".into(), moment_id: post.moments.last().cloned() });
        }
        let voice = self.voice().await?;
        let brief = Brief { post, lines, moments, rules: &rules, voice: &voice, account, spoken: spoken.as_deref(), note: &video.note };
        let finished = match &edit { Some(edit) => self.finish(shift, video, edit, &brief, &mut piece).await?, None => self.write(shift, video, &brief, &mut piece).await? };
        if !finished { return Ok(false); }
        self.store.save_piece(Some(&video.id), index, &piece, &[], true).await?;
        for read in &piece.reads { self.store.read(&id, read, None).await?; }
        Ok(true)
    }

    /// Cuts, shows it to a stranger, and cuts again until the stranger gets it. A cut that never
    /// makes sense on its own is dropped, and the creator is told.
    #[allow(clippy::too_many_arguments)]
    async fn cut(&self, shift: &Shift<'_>, video: &Video, lines: &[Line], moments: &[Moment], id: &str, post: &Post, rules: &[Rule]) -> Result<Option<(Edit, Vec<StrangerRead>, String)>> {
        let brain = self.brain()?;
        let path = PathBuf::from(&video.path);
        let style = rules::brief(rules, post.platform);
        let mut reads: Vec<StrangerRead> = Vec::new();
        let mut first: Option<(Vec<Cut>, String)> = None;
        let mut last: Option<(team::CutList, team::Look, String)> = None;
        // The newest cut a stranger understood, even if it didn't move him.
        let mut clear: Option<(u32, Vec<Cut>, String, String)> = None;
        for version in 1..=TRIES {
            let again = last.as_ref().map(|(cut, read, gap)| Again { cut, read, gap });
            let answer = team::cut(brain, post, lines, moments, &style, again).await?;
            let list = &answer.value;
            let owner = |line: usize| moments.iter().find(|m| (m.lines.0..=m.lines.1).contains(&line)).map_or_else(|| post.moments[0].clone(), |m| m.id.clone());
            let parts: Vec<_> = list.parts.iter().map(|take| (owner(take.from_line), lines[take.from_line].first, lines[take.to_line].last, take.focus)).collect();
            let mut timeline = cuts::assemble(&video.words, &parts, video.duration);
            // Words the creator never wants to hear go before anyone sees the cut.
            let probe = Piece { id: id.into(), day: String::new(), time: String::new(), platform: post.platform, expert: Mate::Juno, job: post.job, title: String::new(), caption: String::new(), hashtags: vec![], audio: None, reads: vec![], reasons: vec![], body: Body::Video { src: String::new(), file: String::new(), poster: String::new(), duration: 0.0, hook: String::new(), cuts: timeline.clone(), struck: vec![], first_cut: None } };
            let (_, struck, used) = rules::enforce(probe, rules);
            if !struck.is_empty() { let cleaner = cuts::without(&timeline, &struck.into_iter().collect()); if !cleaner.is_empty() { timeline = cleaner; self.store.used(&used).await?; } }

            if let (Some(before), false) = (reads.last_mut(), list.fixed.is_empty()) { before.fix = Some(Fix { by: Mate::Juno, what: list.fixed.clone() }); }
            shift.say(Mate::Juno, if version == 1 { EventKind::Decided } else { EventKind::Fixed }, &list.say, post.moments.last().map(String::as_str), Some(id)).await?;
            shift.note(Mate::Juno, &format!("{id}-cut-{version}"), format!("Cut for {}: {}", post.platform.label(), post.idea), &answer, serde_json::to_string(&list.parts)?, list.why.clone(), vec![if list.fixed.is_empty() { list.say.clone() } else { list.fixed.clone() }]).await;

            let look = team::look(brain, post.platform, self.as_seen(&path, &timeline, &list.hook).await?).await?;
            let same = team::compare(brain, &post.idea, &look.value).await?.value;
            let landed = team::landed(&look.value, same.same);
            let lost = landed == Landed::Lost;
            tracing::info!(id, version, ?landed, same = same.same, lost_at = ?look.value.lost_at, kept = look.value.kept, stayed = look.value.stayed, gap = same.gap, "a stranger looked");
            reads.push(StrangerRead { version, heard: look.value.heard.clone(), lost_at: look.value.lost_at.filter(|_| lost), promise: look.value.promise.clone(), next: look.value.next.clone(), verdict: if lost { Verdict::Lost } else { Verdict::Clear }, fix: None });
            shift.say(Mate::Sam, if landed == Landed::Well { EventKind::Done } else { EventKind::SentBack }, &look.value.heard, None, Some(id)).await?;

            if !lost { clear = Some((version, timeline.clone(), list.hook.clone(), list.why.clone())); }
            if first.is_none() { first = Some((timeline, list.hook.clone())); }
            if landed == Landed::Well || (clear.is_some() && version >= 2) { break; }
            let gap = if lost { same.gap } else { "He understood it, but it didn't hold him. Get to the point sooner, or give him a better reason to stay.".to_owned() };
            last = Some((answer.value, look.value, gap));
        }
        if let Some((version, timeline, hook, why)) = clear {
            // Later tries that went wrong didn't happen, as far as this post is concerned.
            reads.truncate(version as usize);
            if let Some(read) = reads.last_mut() { read.fix = None; }
            return Ok(Some((Edit { hook, timeline, first: first.map(|(cuts, _)| cuts).filter(|_| version > 1) }, reads, why)));
        }
        shift.say(Mate::Idris, EventKind::Decided, &format!("“{}” never made sense without the full video. It's out.", post.title), post.moments.last().map(String::as_str), None).await?;
        Ok(None)
    }

    /// What a viewer gets: the picture every couple of seconds, the hook, and the words as they come.
    async fn as_seen(&self, path: &std::path::Path, cuts: &[Cut], hook: &str) -> Result<Vec<Part>> {
        let length = cuts::length(cuts);
        let step = (length / 9.0).max(1.6);
        let mut parts = vec![Part::Text(format!("A vertical video, {length:.0} seconds. Big text on screen for the first two seconds: “{hook}”"))];
        let mut times = Vec::new();
        for cut in cuts { let mut at = cut.start + 0.2; while at < cut.end - 0.1 { times.push((at, cut.source.start + (at - cut.start))); at += step; } }
        let frames = join_all(times.into_iter().map(|(at, source)| async move { self.ffmpeg.frame(path, source, 480).await.ok().map(|jpeg| (at, jpeg)) })).await;
        for (at, jpeg) in frames.into_iter().flatten() { parts.push(Part::Text(format!("{at:.1}s"))); parts.push(Part::Picture(jpeg)); }
        let heard = cuts.iter().flat_map(|cut| &cut.words).fold((String::new(), -9.0), |(mut text, stamp), word| { if word.start - stamp > 1.5 { text += &format!("\n{:.1}s ", word.start); text += &word.text; (text, word.start) } else { text.push(' '); text += &word.text; (text, stamp) } }).0;
        parts.push(Part::Text(format!("What you hear:{heard}")));
        Ok(parts)
    }

    /// What a post will look like once its files are made. The names are known before they exist.
    fn body(video: &Video, id: &str, edit: &Edit) -> Body {
        let link = |name: String| Self::link(&video.id, &name);
        Body::Video {
            src: link(format!("{id}.mp4")), file: link(format!("{id}-final-0.mp4")), poster: link(format!("{id}.jpg")), duration: cuts::length(&edit.timeline), hook: edit.hook.clone(), cuts: edit.timeline.clone(), struck: vec![],
            first_cut: edit.first.as_ref().map(|cuts| Box::new(FirstCut { src: link(format!("{id}-v1.mp4")), poster: link(format!("{id}-v1.jpg")), duration: cuts::length(cuts), cuts: cuts.clone() })),
        }
    }
    async fn render(&self, video: &Video, id: &str, edit: &Edit) -> Result<()> {
        let (folder, path) = (self.folder(&video.id), PathBuf::from(&video.path));
        let (clean, poster) = (folder.join(format!("{id}.mp4")), folder.join(format!("{id}.jpg")));
        let first = async {
            let Some(cuts) = &edit.first else { return Ok(()) };
            let (clean, poster) = (folder.join(format!("{id}-v1.mp4")), folder.join(format!("{id}-v1.jpg")));
            self.ffmpeg.render(&path, video.sound, cuts, Rendered { clean: &clean, captioned: None, poster: &poster }).await
        };
        tokio::try_join!(self.caption_video(video, id, 0, &edit.hook, &edit.timeline, Some((&clean, &poster))), first)?;
        Ok(())
    }
    /// Makes the video and writes what goes with it at the same time.
    async fn finish(&self, shift: &Shift<'_>, video: &Video, edit: &Edit, brief: &Brief<'_>, piece: &mut Piece) -> Result<bool> {
        let id = piece.id.clone();
        let ((), done) = tokio::try_join!(self.render(video, &id, edit), self.write(shift, video, brief, piece))?;
        // If the hook changed while it was being drawn, draw it again.
        if let Body::Video { hook, file, .. } = &mut piece.body && *hook != edit.hook { *file = self.caption_video(video, &id, 1, hook, &edit.timeline, None).await?; }
        Ok(done)
    }

    /// Renders the file the creator uploads. Returns its link.
    async fn caption_video(&self, video: &Video, id: &str, version: u32, hook: &str, timeline: &[Cut], clean: Option<(&PathBuf, &PathBuf)>) -> Result<String> {
        let folder = self.folder(&video.id);
        let name = format!("{id}-final-{version}.mp4");
        let ass = folder.join(format!("{id}-{version}.ass"));
        tokio::fs::write(&ass, captions::ass(&self.slides.hook_lines(hook), timeline)).await?;
        let (spare, spare_poster) = (folder.join(format!("{id}-{version}-clean.mp4")), folder.join(format!("{id}-{version}-clean.jpg")));
        let (clean_file, poster) = clean.map_or((&spare, &spare_poster), |pair| pair);
        let target = folder.join(&name);
        self.ffmpeg.render(&PathBuf::from(&video.path), video.sound, timeline, Rendered { clean: clean_file, captioned: Some((&target, &ass, &self.fonts)), poster }).await?;
        if clean.is_none() { for file in [&spare, &spare_poster] { tokio::fs::remove_file(file).await.ok(); } }
        tokio::fs::remove_file(&ass).await.ok();
        Ok(Self::link(&video.id, &name))
    }

    /// Drafts, checks the source, applies house rules, and for posts without a video asks the stranger.
    async fn write(&self, shift: &Shift<'_>, video: &Video, brief: &Brief<'_>, piece: &mut Piece) -> Result<bool> {
        let (brain, post) = (self.brain()?, brief.post);
        let mut last: Option<(team::Draft, String)> = None;
        for version in 1..=2_u32 {
            let answer = team::draft(brain, brief, last.as_ref().map(|(draft, trouble)| (draft, trouble.clone()))).await?;
            let draft = &answer.value;
            if let (Some(before), true) = (piece.reads.last_mut(), last.is_some()) { before.fix = Some(Fix { by: piece.expert, what: draft.say.clone() }); }
            fill(piece, draft, post);
            shift.say(piece.expert, if version == 1 { EventKind::Decided } else { EventKind::Fixed }, &draft.say, None, Some(&piece.id)).await?;
            shift.note(piece.expert, &format!("{}-draft-{version}", piece.id), format!("Write for {}: {}", post.platform.label(), post.idea), &answer, piece.texts().iter().map(|(_, text)| text.as_str()).collect::<Vec<_>>().join("\n\n"), draft.reasons.first().map(|r| r.text.clone()).unwrap_or_default(), draft.reasons.iter().map(|r| r.text.clone()).collect()).await;

            // Vera reads everything except the creator's own recorded words.
            let texts: Vec<_> = piece.texts().into_iter().filter(|(place, _)| place != "Spoken").collect();
            let checked = team::check(brain, brief.lines, brief.moments, &texts).await?;
            let broken = checked.value.claims.iter().filter(|c| !c.holds).count();
            self.store.save_piece(Some(&video.id), 0, piece, &[], false).await?;
            self.store.claims(&piece.id, &checked.value.claims.iter().map(|c| (c.sentence.clone(), c.line, c.line.map(|l| brief.lines[l].start), c.holds, c.repair.clone())).collect::<Vec<_>>()).await?;
            if broken > 0 {
                repair(piece, &checked.value.claims);
                shift.say(Mate::Vera, EventKind::SentBack, &checked.value.say, None, Some(&piece.id)).await?;
            }
            shift.note(Mate::Vera, &format!("{}-check-{version}", piece.id), "Check every claim against the video".into(), &checked, format!("{} claims, {broken} without a source", checked.value.claims.len()), checked.value.say.clone(), checked.value.claims.iter().filter(|c| !c.holds).map(|c| c.sentence.clone()).collect()).await;

            let (ruled, _, used) = rules::enforce(piece.clone(), brief.rules);
            if !used.is_empty() { *piece = ruled; self.store.used(&used).await?; shift.say(Mate::Odette, EventKind::Fixed, "Fixed one that broke your house style.", None, Some(&piece.id)).await?; }
            piece.reasons.retain(|reason| reason.by == Mate::Juno);
            piece.reasons.extend(team::reasons(draft, post, brief.account, brief.moments));

            if post.format == Format::Video { return Ok(true); }
            if post.format == Format::Slides { self.draw(video, brief.lines, draft, piece).await?; }
            if empty(piece) { last = Some((answer.value, "Nothing in it could be backed by the video.".into())); continue; }
            let look = team::look(brain, post.platform, self.as_read(video, piece).await?).await?;
            let same = team::compare(brain, &post.idea, &look.value).await?.value;
            let landed = team::landed(&look.value, same.same);
            let lost = landed == Landed::Lost;
            tracing::info!(id = piece.id, version, ?landed, same = same.same, kept = look.value.kept, stayed = look.value.stayed, gap = same.gap, "a stranger read it");
            piece.reads.push(StrangerRead { version, heard: look.value.heard.clone(), lost_at: None, promise: look.value.promise.clone(), next: look.value.next.clone(), verdict: if lost { Verdict::Lost } else { Verdict::Clear }, fix: None });
            shift.say(Mate::Sam, if lost { EventKind::SentBack } else { EventKind::Done }, &look.value.heard, None, Some(&piece.id)).await?;
            if landed == Landed::Well || (!lost && version == 2) { return Ok(true); }
            let gap = if lost { same.gap } else { "Nothing. They understood it, but it didn't hold them.".to_owned() };
            last = Some((answer.value, format!("A stranger said: {}\nThey were missing: {gap}", look.value.heard)));
        }
        shift.say(Mate::Idris, EventKind::Decided, &format!("“{}” didn't hold up on its own. It's out.", post.title), None, None).await?;
        self.store.drop_piece(&piece.id).await?;
        Ok(false)
    }

    async fn draw(&self, video: &Video, lines: &[Line], draft: &team::Draft, piece: &mut Piece) -> Result<()> {
        let (folder, path) = (self.folder(&video.id), PathBuf::from(&video.path));
        let Body::Slides { slides } = &mut piece.body else { return Ok(()) };
        for (i, slide) in slides.iter_mut().enumerate() {
            let line = &lines[draft.slides.get(i).map_or(0, |s| s.line)];
            let jpeg = self.ffmpeg.frame(&path, line.start + (line.end - line.start) * 0.7, 1920).await?;
            let png = self.slides.slide(Some(&jpeg), &slide.heading, &slide.body)?;
            let (still, card) = (format!("{}-s{}.jpg", piece.id, i + 1), format!("{}-s{}.png", piece.id, i + 1));
            tokio::fs::write(folder.join(&still), jpeg).await?;
            tokio::fs::write(folder.join(&card), png).await?;
            (slide.image, slide.file) = (Some(Self::link(&video.id, &still)), Some(Self::link(&video.id, &card)));
        }
        Ok(())
    }

    async fn as_read(&self, video: &Video, piece: &Piece) -> Result<Vec<Part>> {
        let mut parts = Vec::new();
        match &piece.body {
            Body::Slides { slides } => {
                for (i, slide) in slides.iter().enumerate() {
                    parts.push(Part::Text(format!("Slide {} of {}: {} {}", i + 1, slides.len(), slide.heading, slide.body)));
                    let still = self.folder(&video.id).join(format!("{}-s{}.jpg", piece.id, i + 1));
                    if let Ok(jpeg) = self.ffmpeg.frame(&still, 0.0, 480).await { parts.push(Part::Picture(jpeg)); }
                }
                parts.push(Part::Text(format!("Underneath: {}", piece.caption)));
            }
            Body::Text { posts } => parts.push(Part::Text(posts.join("\n\n---\n\n"))),
            Body::Video { .. } => {}
        }
        Ok(parts)
    }

    // What the creator does with it afterwards

    /// Brings a moment back from the cutting room as a finished spare post.
    pub async fn revive(&self, moment_id: &str) -> Result<Piece> {
        let video_id = moment_id.rsplit_once("-m").context("That isn't a moment")?.0.to_owned();
        let video = self.store.video(&video_id).await?.context("That video is gone")?;
        let moments: Vec<Moment> = self.store.moments(&video_id).await?.into_iter().map(|(m, _)| m).collect();
        let moment = moments.iter().find(|m| m.id == moment_id).context("That moment is gone")?;
        if moment.kind == MomentKind::Private { bail!("You marked this one private"); }
        let id = format!("{moment_id}-spare");
        if let Some(have) = self.store.piece(&id).await? { return Ok(have.piece); }
        let lines = cuts::lines(&video.words);
        let post = Post { day: "Spare".into(), time: "Any day".into(), platform: Platform::Tiktok, job: Job::Deepen, format: Format::Video, title: moment.title.clone(), moments: moment.needs.iter().cloned().chain([moment.id.clone()]).collect(), idea: moment.said.clone(), why: String::new(), say: String::new() };
        let shift = Shift { studio: self, video: video_id.clone(), began: Instant::now(), offset: self.store.said(&video_id).await?.last().map_or(0.0, |(_, e)| e.at + 1.0) };
        let index = self.store.pieces(&video_id).await?.len() + 100;
        let rules = self.store.rules().await?;
        let mut piece = Piece { id: id.clone(), day: post.day.clone(), time: post.time.clone(), platform: post.platform, expert: Mate::Kiki, job: post.job, title: post.title.clone(), caption: String::new(), hashtags: vec![], audio: None, reads: vec![], reasons: vec![Reason { by: Mate::Idris, text: "You brought it back, so it's a spare. The week still does its job without it.".into(), status: "source".into(), moment_id: Some(moment.id.clone()) }], body: Body::Text { posts: vec![] } };
        let (edit, reads, _) = self.cut(&shift, &video, &lines, &moments, &id, &post, &rules).await?.context("We tried three times, and it still doesn't make sense without the full video")?;
        (piece.body, piece.reads) = (Self::body(&video, &id, &edit), reads);
        let spoken = body_words(&piece.body);
        let voice = self.voice().await?;
        let brief = Brief { post: &post, lines: &lines, moments: &moments, rules: &rules, voice: &voice, account: None, spoken: Some(&spoken), note: &video.note };
        self.finish(&shift, &video, &edit, &brief, &mut piece).await?;
        self.store.save_piece(Some(&video_id), index, &piece, &[], true).await?;
        self.store.use_moment(&video_id, moment_id).await?;
        Ok(piece)
    }

    /// Renders the upload again without the words the creator struck out.
    /// Does nothing when the file is already right.
    pub async fn recut(&self, id: &str) -> Result<()> {
        let _turn = self.cutting.lock().await;
        let Some(StoredPiece { piece, strikes, video_id: Some(video_id), .. }) = self.store.piece(id).await? else { return Ok(()) };
        let video = self.store.video(&video_id).await?.context("That video is gone")?;
        let Body::Video { file, hook, cuts, struck, .. } = &piece.body else { return Ok(()) };
        if *struck == strikes { return Ok(()); }
        let left = cuts::without(cuts, &strikes.iter().cloned().collect());
        if left.is_empty() { bail!("There would be nothing left to show"); }
        let version = file.rsplit_once("-final-").and_then(|(_, tail)| tail.trim_end_matches(".mp4").parse::<u32>().ok()).unwrap_or(0) + 1;
        let made = self.caption_video(&video, id, version, hook, &left, None).await?;
        // They may have struck something else while this was rendering. The newest choice wins.
        if self.store.piece(id).await?.is_some_and(|now| now.strikes == strikes) { self.store.set_file(id, &made, &strikes).await?; }
        Ok(())
    }

    /// Reads a correction the way Odette would, and shows what it would do to this post.
    pub async fn understand(&self, piece: Option<&Piece>, said: &str) -> Result<(rules::ReadCorrection, Option<Change>)> {
        let read = team::read_correction(self.brain()?, said, piece).await?;
        let change = read.value.change();
        self.store.corrected(piece.map(|p| p.id.as_str()), said, change.as_ref(), None).await?;
        Ok((read.value, change))
    }

    /// Tries a rule on everything approved before, first in code and then, for rules only a reader
    /// can judge, by reading.
    pub async fn try_rule(&self, change: &Change, scope: &Scope, but: Option<&str>) -> Result<RuleCheck> {
        let approved = self.store.approved(but).await?;
        let Change::Rewrite { instruction, test } = change else { return Ok(rules::check(change, scope, &approved)) };
        // The most recent ones say most about how the creator writes now.
        let posts: Vec<&Piece> = approved.iter().filter(|piece| scope.covers(piece.platform)).take(30).collect();
        if posts.is_empty() { return Ok(RuleCheck::default()); }
        let broken = team::judge(self.brain()?, instruction, test, &posts).await?.value.broken;
        Ok(RuleCheck { fits: posts.len() - broken.len(), clashes: broken.into_iter().map(|b| rules::Clash { piece_id: posts[b.post].id.clone(), piece_title: posts[b.post].title.clone(), platform: posts[b.post].platform, line: b.line }).collect() })
    }

    /// What a change would do to one post. Nothing is saved.
    pub async fn preview(&self, stored: &StoredPiece, change: &Change) -> Result<rules::Applied> {
        let piece = &stored.piece;
        let Change::Rewrite { instruction, .. } = change else { return Ok(rules::apply(piece, change)) };
        if rules::written(piece).is_empty() { return Ok(rules::rewritten(piece, &[])); }
        let (brain, rules) = (self.brain()?, self.store.rules().await?);
        let answer = team::rework(brain, piece, instruction, &rules, &self.voice().await?).await?;
        let mut next = rules::rewritten(piece, &answer.value.parts).piece;
        // A new way of saying it still has to be true.
        if let Some(video) = match &stored.video_id { Some(id) => self.store.video(id).await?, None => None } {
            let lines = cuts::lines(&video.words);
            let moments: Vec<Moment> = self.store.moments(&video.id).await?.into_iter().map(|(m, _)| m).collect();
            let checked = team::check(brain, &lines, &moments, &rules::written(&next)).await?;
            repair(&mut next, &checked.value.claims);
            if empty(&next) { next = piece.clone(); }
        }
        let next = rules::enforce(next, &rules).0;
        Ok(rules::Applied { edits: rules::difference(piece, &next), piece: next, strikes: Vec::new() })
    }

    /// Saves a post its owner changed, and brings its files up to date.
    pub async fn change(self: &Arc<Self>, stored: &StoredPiece, mut piece: Piece, strikes: Vec<String>) -> Result<StoredPiece> {
        if let (Body::Slides { slides: old }, Body::Slides { slides }, Some(video)) = (&stored.piece.body, &mut piece.body, &stored.video_id) {
            let version = uuid::Uuid::new_v4().simple().to_string();
            for (i, (slide, old)) in slides.iter_mut().zip(old).enumerate() {
                if slide.heading == old.heading && slide.body == old.body { continue; }
                let folder = self.folder(video);
                let still = tokio::fs::read(folder.join(format!("{}-s{}.jpg", piece.id, i + 1))).await.ok();
                let card = format!("{}-s{}.png", piece.id, i + 1);
                tokio::fs::write(folder.join(&card), self.slides.slide(still.as_deref(), &slide.heading, &slide.body)?).await?;
                // A new address, so no browser shows the slide it remembers.
                slide.file = Some(format!("{}?v={}", Self::link(video, &card), &version[..6]));
            }
        }
        self.store.save_piece(stored.video_id.as_deref(), 0, &piece, &strikes, true).await?;
        if strikes != stored.strikes {
            self.store.set_strikes(&piece.id, &strikes).await?;
            let (studio, id) = (self.clone(), piece.id.clone());
            tokio::spawn(async move { if let Err(error) = studio.recut(&id).await { tracing::error!(id, "not recut: {error:#}"); } });
        }
        self.store.piece(&piece.id).await?.context("That post is gone")
    }

    /// Applies a new rule to every post still waiting for a yes, and returns the ones it changed.
    pub async fn follow(self: &Arc<Self>, rule: &Rule, but: Option<&str>) -> Result<Vec<StoredPiece>> {
        let (Some(change), Some(video)) = (&rule.change, self.store.video("current").await?) else { return Ok(Vec::new()) };
        let mut waiting: Vec<StoredPiece> = self.store.pieces(&video.id).await?.into_iter().filter(|p| p.review == Review::Waiting && rule.scope.covers(p.piece.platform) && but != Some(p.piece.id.as_str())).collect();
        if let Change::Rewrite { instruction, test } = change && !waiting.is_empty() {
            let broken = team::judge(self.brain()?, instruction, test, &waiting.iter().map(|p| &p.piece).collect::<Vec<_>>()).await?.value.broken;
            let mut at = 0;
            waiting.retain(|_| { at += 1; broken.iter().any(|b| b.post == at - 1) });
        }
        let changed = join_all(waiting.iter().map(|stored| async move {
            let done = self.preview(stored, change).await?;
            if done.edits.is_empty() { return Ok(None); }
            let mut strikes = [stored.strikes.clone(), done.strikes].concat();
            strikes.sort(); strikes.dedup();
            // Never strike out a whole video on the creator's behalf.
            if let Body::Video { cuts, .. } = &stored.piece.body && cuts::without(cuts, &strikes.iter().cloned().collect()).is_empty() { strikes = stored.strikes.clone(); }
            self.change(stored, done.piece, strikes).await.map(Some)
        })).await.into_iter().filter_map(Result::transpose).collect::<Result<Vec<_>>>()?;
        if !changed.is_empty() { self.store.used_on(&rule.id, changed.len()).await?; }
        Ok(changed)
    }

    /// Lets the team use a private moment, or takes it back. A private moment has no files at all.
    pub async fn allow(&self, moment_id: &str, private: bool) -> Result<bool> {
        let video_id = moment_id.rsplit_once("-m").context("That isn't a moment")?.0;
        let Some(video) = self.store.video(video_id).await? else { return Ok(false) };
        let Some((moment, _)) = self.store.moments(&video.id).await?.into_iter().find(|(m, _)| m.id == moment_id) else { return Ok(false) };
        let folder = self.folder(&video.id);
        let (clip, still) = (folder.join(format!("{moment_id}.mp4")), folder.join(format!("{moment_id}.jpg")));
        if private { for file in [&clip, &still] { tokio::fs::remove_file(file).await.ok(); } }
        else { self.ffmpeg.excerpt(&PathBuf::from(&video.path), moment.at, moment.at + moment.duration, &clip, &still).await?; }
        self.store.set_private(moment_id, private).await
    }

    /// Makes a rule everyone follows. The creator has already seen the exact words.
    pub async fn accept(self: &Arc<Self>, rule: &Rule) -> Result<()> {
        self.store.accept(rule).await?;
        let (key, text) = taught(rule);
        self.learn(&key, &text).await
    }
    /// Teaches the Mind one thing.
    pub async fn learn(self: &Arc<Self>, key: &str, text: &str) -> Result<()> { self.store.remember(key, text).await?; self.send_word(); Ok(()) }
    /// Teaches the Mind what one account showed us, and how sure we are.
    pub async fn learn_pattern(self: &Arc<Self>, account: &str, pattern: &str) -> Result<()> {
        let accounts = self.store.accounts().await?;
        let Some((a, p)) = accounts.iter().find(|a| a.id == account).and_then(|a| Some((a, a.patterns.iter().find(|p| p.id == pattern)?))) else { return Ok(()) };
        let (key, text) = noticed(a, p);
        self.learn(&key, &text).await
    }
    /// Has the Mind let go of some things.
    pub async fn unlearn(self: &Arc<Self>, keys: impl IntoIterator<Item = String>) -> Result<()> { for key in keys { self.store.unremember(&key).await?; } self.send_word(); Ok(()) }

    pub async fn portrait(&self, video: &str) -> Result<Vec<Trait>> {
        let have = self.store.traits().await?;
        if !have.is_empty() { return Ok(have); }
        let video = self.store.video(video).await?.context("Give us a video first")?;
        let lines = cuts::lines(&video.words);
        let moments: Vec<Moment> = self.store.moments(&video.id).await?.into_iter().map(|(moment, _)| moment).collect();
        let answer = team::portrait(self.brain()?, &lines, &moments).await?;
        let traits: Vec<Trait> = answer.value.traits.into_iter().filter(|t| t.line < lines.len()).take(5).enumerate().map(|(i, t)| Trait { id: format!("t{}", i + 1), r#trait: t.habit, detail: t.detail, quote: lines[t.line].text.clone(), from: format!("{}, {}", video.title, team::clock(lines[t.line].start)), crossed: false }).collect();
        self.store.save_traits(&traits).await?;
        Ok(traits)
    }
}

/// A rule and a lesson, the way the Mind keeps them.
fn taught(rule: &Rule) -> (String, String) { (format!("rule:{}", rule.id), format!("A rule from the creator for {}: {}", rule.scope.describe(), rule.text)) }
fn noticed(a: &Account, p: &Pattern) -> (String, String) {
    let sure = match p.status { PatternStatus::Proven => "Proven", PatternStatus::Dropped => "Turned out not to hold", PatternStatus::Testing => "Being tested, not proven yet", PatternStatus::Platform => "Said by the platform" };
    (format!("pattern:{}", p.id), format!("{sure}, on the creator's {} account {} only: {}", a.platform.label(), a.handle, p.text))
}

fn long_day(day: &str) -> &str { match day { "Mon" => "Monday", "Tue" => "Tuesday", "Wed" => "Wednesday", "Thu" => "Thursday", "Fri" => "Friday", "Sat" => "Saturday", "Sun" => "Sunday", other => other } }
fn body_words(body: &Body) -> String { match body { Body::Video { cuts, .. } => cuts.iter().flat_map(|cut| cut.words.iter().map(|w| w.text.as_str())).collect::<Vec<_>>().join(" "), _ => String::new() } }

fn fill(piece: &mut Piece, draft: &team::Draft, post: &Post) {
    piece.caption = draft.caption.clone();
    piece.hashtags = draft.hashtags.clone();
    piece.audio = (post.format == Format::Video && !draft.audio.trim().is_empty()).then(|| draft.audio.clone());
    match post.format {
        Format::Video => {}
        Format::Slides => piece.body = Body::Slides { slides: draft.slides.iter().map(|s| Slide { image: None, file: None, heading: s.heading.clone(), body: s.body.clone() }).collect() },
        Format::Text => { piece.body = Body::Text { posts: draft.posts.clone() }; piece.caption = String::new(); }
    }
}
fn repair(piece: &mut Piece, claims: &[team::Claim]) {
    piece.caption = team::repair(&piece.caption, claims);
    match &mut piece.body {
        Body::Text { posts } => { for post in posts.iter_mut() { *post = team::repair(post, claims); } posts.retain(|post| !post.is_empty()); }
        Body::Slides { slides } => { for slide in slides.iter_mut() { slide.heading = team::repair(&slide.heading, claims); slide.body = team::repair(&slide.body, claims); } }
        Body::Video { hook, .. } => *hook = team::repair(hook, claims),
    }
}
fn empty(piece: &Piece) -> bool { match &piece.body { Body::Text { posts } => posts.is_empty(), Body::Slides { slides } => slides.len() < 2, Body::Video { cuts, .. } => cuts.is_empty() } }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pictures_cover_the_video_without_crowding() {
        let times = Studio::picture_times(860.0, &[10.0, 10.5, 11.0, 400.0]);
        assert!(times.len() <= 20 && times.len() >= 12);
        assert!(times.windows(2).all(|pair| pair[1] - pair[0] >= 2.5));
        assert!(Studio::picture_times(6.0, &[]).iter().all(|t| *t < 6.0));
    }
}
