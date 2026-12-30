//! What each teammate is asked, what they answer, and what code checks before anyone believes it.

use anyhow::{Result, bail};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::{brain::{Answer, Ask, Brain, Effort, Part}, platforms, rules::{self, ReadCorrection}, types::*};

pub fn clock(seconds: f64) -> String { let s = seconds.max(0.0) as u64; format!("{}:{:02}", s / 60, s % 60) }

/// The transcript as numbered lines, so an answer can point at exact places in the video.
pub fn numbered(lines: &[Line]) -> String {
    lines.iter().enumerate().map(|(i, line)| format!("{i} [{}] {}", clock(line.start), line.text)).collect::<Vec<_>>().join("\n")
}
/// Whether a line was said in a moment that isn't for the public.
fn private(line: usize, moments: &[Moment]) -> bool { moments.iter().any(|m| m.kind == MomentKind::Private && (m.lines.0..=m.lines.1).contains(&line)) }
/// The transcript for anyone whose work ends up in public. Private lines keep their number, so the
/// others still point at the right place, but not their words.
fn open_to_all(lines: &[Line], moments: &[Moment]) -> String {
    let shown: Vec<Line> = lines.iter().enumerate().map(|(i, line)| if private(i, moments) { Line { text: "(private, not for any post)".into(), ..line.clone() } } else { line.clone() }).collect();
    numbered(&shown)
}
fn or_none(text: &str) -> &str { if text.trim().is_empty() { "None." } else { text } }
fn shown(found: &[String]) -> String { found.iter().map(|hit| format!("- {}", hit.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(500).collect::<String>())).collect::<Vec<_>>().join("\n") }

/// Text from a file or a model can't be allowed to close the tag it sits in.
pub fn tag(name: &str, body: &str) -> String { format!("<{name}>\n{}\n</{name}>", body.replace(&format!("</{name}"), &format!("< /{name}"))) }

// Mara

#[derive(Debug, Deserialize, JsonSchema)]
pub struct Map {
    /// What the creator would call this video. Their words, under 70 characters.
    pub title: String,
    /// The one thing a viewer gets from the whole video, in a sentence.
    pub promise: String,
    pub moments: Vec<Found1>,
}
#[derive(Debug, Deserialize, JsonSchema)]
pub struct Found1 {
    /// Two to five plain words.
    pub title: String,
    pub kind: MomentKind,
    /// First transcript line number, including whatever sets it up right before.
    pub from_line: usize,
    /// Last transcript line number, once the thought is finished.
    pub to_line: usize,
    /// Positions in this list (starting at 0) of moments a stranger must see first. Empty if it stands alone.
    pub needs: Vec<usize>,
    /// What is on screen, under 70 characters.
    pub shows: String,
    /// Where the important thing sits in the picture, 0 is the left edge and 1 the right.
    pub focus: f64,
    pub why: String,
    pub say: String,
}

pub async fn map(brain: &Brain, lines: &[Line], pictures: Vec<(f64, Vec<u8>)>, note: &str, before: &[String]) -> Result<Answer<Map>> {
    let mut parts: Vec<Part> = vec![tag("transcript", &numbered(lines)).into()];
    for (at, jpeg) in pictures { parts.push(format!("The picture at {}:", clock(at)).into()); parts.push(Part::Picture(jpeg)); }
    parts.push(tag("creator_note", or_none(note)).into());
    parts.push(tag("earlier_work", or_none(&shown(before))).into());
    parts.push("Map this video. Transcript lines are numbered; use those numbers. Find between 5 and 14 moments, in the order they happen, and don't let them overlap. Use kind `private` for anything that isn't for the public. If something contradicts or continues earlier work, say so in `why`.".into());
    let mut answer = brain.ask::<Map>(Ask { who: Mate::Mara, parts, effort: Effort::High, room: 16_000 }).await?;
    check_map(&mut answer.value, lines.len())?;
    Ok(answer)
}

/// Drops moments that point nowhere and repairs what they depend on.
pub fn check_map(map: &mut Map, lines: usize) -> Result<()> {
    let old = std::mem::take(&mut map.moments);
    let mut kept: Vec<(usize, Found1)> = Vec::new();
    for (index, mut moment) in old.into_iter().enumerate() {
        moment.to_line = moment.to_line.min(lines.saturating_sub(1));
        if moment.from_line > moment.to_line || kept.last().is_some_and(|(_, last)| moment.from_line <= last.to_line) { continue; }
        kept.push((index, moment));
    }
    let place = |old: usize| kept.iter().position(|(index, _)| *index == old);
    let needs: Vec<Vec<usize>> = kept.iter().enumerate().map(|(now, (_, moment))| moment.needs.iter().filter_map(|need| place(*need)).filter(|need| *need != now && kept[*need].1.kind != MomentKind::Private).collect()).collect();
    map.moments = kept.into_iter().zip(needs).map(|((_, moment), needs)| Found1 { needs, focus: moment.focus.clamp(0.0, 1.0), ..moment }).collect();
    if map.moments.iter().filter(|moment| moment.kind != MomentKind::Private).count() < 2 { bail!("There isn't enough here for a week of posts"); }
    Ok(())
}

// Idris

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub enum Format { #[serde(rename = "video")] Video, #[serde(rename = "slides")] Slides, #[serde(rename = "text")] Text }

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct Plan {
    /// The one idea this week serves.
    pub idea: String,
    pub posts: Vec<Post>,
    pub left_out: Vec<LeftOut>,
    pub say: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct Post {
    /// Mon, Tue, Wed, Thu, Fri, Sat or Sun.
    pub day: String,
    /// 24-hour time such as 18:30.
    pub time: String,
    pub platform: Platform,
    pub job: Job,
    pub format: Format,
    /// Under 40 characters. For the creator's eyes, not the audience's.
    pub title: String,
    /// Moment ids this post is built from.
    pub moments: Vec<String>,
    /// What a stranger should understand after seeing it, in one sentence.
    pub idea: String,
    pub why: String,
    pub say: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct LeftOut { pub moment: String, pub why: String }

const DAYS: [&str; 7] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

pub fn listed(moments: &[Moment]) -> String {
    moments.iter().filter(|moment| moment.kind != MomentKind::Private).map(|m| format!("{} | {} | {} | {}, {:.0}s | needs: {} | shows: {} | “{}”", m.id, m.title, m.kind, clock(m.at), m.duration, if m.needs.is_empty() { "nothing".into() } else { m.needs.join(", ") }, m.shows, m.said)).collect::<Vec<_>>().join("\n")
}

/// Everything needed to choose a week, whoever does the choosing.
pub fn week_brief(title: &str, promise: &str, moments: &[Moment], accounts: &[Account], note: &str, hooks: &[String]) -> Vec<String> {
    let homes = accounts.iter().filter(|a| a.state != "available").map(|a| format!("- {} {}: for {}. {}", a.platform.label(), a.handle, or_none(&a.goal), a.patterns.iter().filter(|p| p.status == PatternStatus::Proven).map(|p| p.text.as_str()).collect::<Vec<_>>().join(" "))).collect::<Vec<_>>().join("\n");
    vec![
        tag("video", &format!("{title}\n{promise}")), tag("moments", &listed(moments)), tag("accounts", or_none(&homes)),
        tag("creator_note", or_none(note)), tag("openings_used_lately", or_none(&hooks.join("\n"))),
        "Plan the week. Choose four to seven posts, at most one a day, on different days. Video posts go to tiktok, instagram or shorts. Slides go to instagram or linkedin. Text goes to linkedin, x or newsletter. Leave `youtube` out; the full video is handled separately. If an account hasn't been set up, still plan for the platforms that suit this video. A post that uses a moment which needs another one must also list the one it needs. Put every public moment you don't use in `left_out`.".into(),
    ]
}
pub async fn plan(brain: &Brain, title: &str, promise: &str, moments: &[Moment], accounts: &[Account], note: &str, hooks: &[String]) -> Result<Answer<Plan>> {
    let parts = week_brief(title, promise, moments, accounts, note, hooks).into_iter().map(Part::from).collect();
    let mut answer = brain.ask::<Plan>(Ask { who: Mate::Idris, parts, effort: Effort::High, room: 12_000 }).await?;
    check_plan(&mut answer.value, moments)?;
    Ok(answer)
}

/// The rules of a week that don't need judgement.
pub fn check_plan(plan: &mut Plan, moments: &[Moment]) -> Result<()> {
    let public = |id: &String| moments.iter().any(|m| m.id == *id && m.kind != MomentKind::Private);
    let mut days = std::collections::HashSet::new();
    let mut invites = 0;
    plan.posts.retain_mut(|post| {
        post.moments.retain(public);
        // Bring whatever a moment depends on, once, ahead of it.
        let needed: Vec<String> = post.moments.iter().flat_map(|id| moments.iter().find(|m| m.id == *id).map(|m| m.needs.clone()).unwrap_or_default()).filter(public).collect();
        for need in needed { if !post.moments.contains(&need) { post.moments.insert(0, need); } }
        post.day = DAYS.iter().find(|day| post.day.to_lowercase().starts_with(&day.to_lowercase())).map_or(String::new(), |day| (*day).to_owned());
        let fits = match post.format { Format::Video => matches!(post.platform, Platform::Tiktok | Platform::Instagram | Platform::Shorts), Format::Slides => matches!(post.platform, Platform::Instagram | Platform::Linkedin), Format::Text => matches!(post.platform, Platform::Linkedin | Platform::X | Platform::Newsletter) };
        let keep = fits && !post.moments.is_empty() && !post.day.is_empty() && days.insert(post.day.clone());
        if keep && post.job == Job::Invite { invites += 1; if invites > 2 { post.job = Job::Deepen; } }
        keep
    });
    plan.posts.sort_by_key(|post| DAYS.iter().position(|day| *day == post.day));
    if plan.posts.is_empty() { bail!("No post in this plan could be made"); }
    let used = |id: &String| plan.posts.iter().any(|post| post.moments.contains(id));
    let mut left: Vec<LeftOut> = plan.left_out.iter().filter(|l| public(&l.moment) && !used(&l.moment)).cloned().collect();
    for m in moments { if public(&m.id) && !used(&m.id) && !left.iter().any(|l| l.moment == m.id) { left.push(LeftOut { moment: m.id.clone(), why: "Good, but it didn't fit this week's idea.".into() }); } }
    plan.left_out = left;
    Ok(())
}

// Juno

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct CutList {
    pub parts: Vec<Take>,
    /// Text on screen for the first two seconds. Under 40 characters.
    pub hook: String,
    /// If this repairs an earlier cut, what you changed. Otherwise empty.
    pub fixed: String,
    pub why: String,
    pub say: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct Take {
    pub from_line: usize,
    pub to_line: usize,
    /// Where the important thing is, 0 left to 1 right.
    pub focus: f64,
}

pub struct Again<'a> { pub cut: &'a CutList, pub read: &'a Look, pub gap: &'a str }

pub async fn cut(brain: &Brain, post: &Post, lines: &[Line], moments: &[Moment], style: &str, again: Option<Again<'_>>) -> Result<Answer<CutList>> {
    let mut parts: Vec<Part> = vec![tag("transcript", &open_to_all(lines, moments)).into(), tag("moments", &listed(moments)).into(), tag("house_style", style).into(),
        tag("post", &format!("For {}. Job: {}. A stranger should understand: {}\nBuilt from: {}", post.platform.label(), post.job, post.idea, post.moments.join(", "))).into()];
    if let Some(again) = again {
        parts.push(tag("your_last_cut", &serde_json::to_string(again.cut)?).into());
        parts.push(tag("what_a_stranger_said", &format!("Heard: {}\nPromise: {}\nThen: {}\nLost at: {}\nWhat's missing: {}", again.read.heard, again.read.promise, again.read.next, again.read.lost_at.map_or("never".into(), |at| format!("{at:.1} seconds")), again.gap)).into());
        parts.push("The stranger didn't get it. Cut it again and fix the cause.".into());
    } else { parts.push("Cut this video. Use transcript line numbers.".into()); }
    let mut answer = brain.ask::<CutList>(Ask { who: Mate::Juno, parts, effort: Effort::High, room: 8_000 }).await?;
    check_cut(&mut answer.value, lines, moments)?;
    Ok(answer)
}

/// Lets a take finish the sentence it's in, and start where that sentence does, when that's only a
/// line or two away. Nothing gives a rough cut away like stopping in the middle of a thought.
fn whole(parts: &mut [Take], lines: &[Line], private: &dyn Fn(usize) -> bool) {
    if !lines.iter().any(|line| crate::cuts::ends(&line.text)) { return; }
    let mut taken: std::collections::HashSet<usize> = parts.iter().flat_map(|take| take.from_line..=take.to_line).collect();
    for take in parts {
        let close = |a: usize, b: usize| lines[b].start - lines[a].end < 1.2;
        for _ in 0..2 {
            let next = take.to_line + 1;
            if crate::cuts::ends(&lines[take.to_line].text) || next >= lines.len() || private(next) || !close(take.to_line, next) || !taken.insert(next) { break; }
            take.to_line = next;
        }
        for _ in 0..2 {
            let Some(before) = take.from_line.checked_sub(1) else { break };
            if crate::cuts::ends(&lines[before].text) || private(before) || !close(before, take.from_line) || !taken.insert(before) { break; }
            take.from_line = before;
        }
    }
}

/// No line that doesn't exist, none twice, nothing private, and a length people will sit through.
pub fn check_cut(cut: &mut CutList, lines: &[Line], moments: &[Moment]) -> Result<()> {
    let private = |line: usize| private(line, moments);
    let mut seen = std::collections::HashSet::new();
    let mut parts = Vec::new();
    for take in &cut.parts {
        let mut run: Option<(usize, usize)> = None;
        for line in take.from_line..=take.to_line.min(lines.len().saturating_sub(1)) {
            if private(line) || !seen.insert(line) { if let Some((a, b)) = run.take() { parts.push(Take { from_line: a, to_line: b, focus: take.focus }); } } else { run = Some(run.map_or((line, line), |(a, _)| (a, line))); }
        }
        if let Some((a, b)) = run { parts.push(Take { from_line: a, to_line: b, focus: take.focus }); }
    }
    whole(&mut parts, lines, &private);
    let mut total = 0.0;
    parts.retain(|take| { let length = lines[take.to_line].end - lines[take.from_line].start; let fits = total + length <= 75.0; if fits { total += length; } fits });
    if parts.is_empty() || total < 2.0 { bail!("The cut came back empty"); }
    cut.parts = parts;
    cut.hook = shorten(&cut.hook, 48);
    Ok(())
}

/// Cuts at a word, never in the middle of one.
pub fn shorten(text: &str, most: usize) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.chars().count() <= most { return text; }
    let mut out = String::new();
    for word in text.split(' ') {
        if out.chars().count() + word.chars().count() + 1 > most { break; }
        if !out.is_empty() { out.push(' '); }
        out.push_str(word);
    }
    out.trim_end_matches([',', ';', ':', '-']).to_owned()
}

// Sam

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct Look {
    pub heard: String,
    /// The second something stopped making sense, or null if it all did. Being bored is not being lost: that belongs in `stayed`.
    pub lost_at: Option<f64>,
    pub promise: String,
    /// Whether it gave you what the opening made you expect.
    pub kept: bool,
    pub next: String,
    /// Whether you would have stayed to the end.
    pub stayed: bool,
}

/// Shows Sam only what a viewer would see. Nothing about who made it or what it is for.
pub async fn look(brain: &Brain, app: Platform, seen: Vec<Part>) -> Result<Answer<Look>> {
    let mut parts = vec![Part::Text(format!("You're scrolling {}. This comes up:", app.label()))];
    parts.extend(seen);
    parts.push("What did you get from that?".into());
    brain.ask::<Look>(Ask { who: Mate::Sam, parts, effort: Effort::Medium, room: 4_000 }).await
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct Same {
    /// Whether the stranger understood the main thing they were meant to.
    pub same: bool,
    /// If not, what they were missing, in one sentence. Otherwise empty.
    pub gap: String,
}
pub async fn compare(brain: &Brain, meant: &str, look: &Look) -> Result<Answer<Same>> {
    brain.ask::<Same>(Ask { who: Mate::Idris, parts: vec![tag("meant", meant).into(), tag("stranger", &format!("{}\n{}", look.heard, look.promise)).into(), "Could this stranger tell a friend the main point of what was meant? Different words are fine, and so is a missing detail. Only a different idea, or no idea, is a failure.".into()], effort: Effort::Low, room: 2_000 }).await
}
/// What a stranger's look means for a post. Not understanding sinks it. Not being interested
/// doesn't: Sam isn't who it was made for, so that earns another try and then the creator's own call.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Landed { Lost, Unmoved, Well }
pub fn landed(look: &Look, same: bool) -> Landed {
    if look.lost_at.is_some() || !same { Landed::Lost } else if !look.kept || !look.stayed { Landed::Unmoved } else { Landed::Well }
}

// The writers

#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct Draft {
    /// The caption or title that goes with a video or slides. Empty for text posts.
    pub caption: String,
    /// Each starts with #. May be empty.
    pub hashtags: Vec<String>,
    /// For videos, what to do about sound, in one sentence. Otherwise empty.
    pub audio: String,
    /// For slides only.
    pub slides: Vec<DraftSlide>,
    /// For text only. One entry per post. For the full YouTube video: title, description, chapters.
    pub posts: Vec<String>,
    pub reasons: Vec<DraftReason>,
    pub say: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct DraftSlide {
    pub heading: String,
    pub body: String,
    /// The transcript line whose picture belongs here.
    pub line: usize,
}
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct DraftReason {
    pub text: String,
    /// The id of a lesson from <account> this rests on, or empty.
    pub lesson: String,
    /// True if this rests on something in <platform_says>.
    pub platform: bool,
    /// A moment id this rests on, or empty.
    pub moment: String,
}

pub struct Brief<'a> { pub post: &'a Post, pub lines: &'a [Line], pub moments: &'a [Moment], pub rules: &'a [Rule], pub voice: &'a str, pub account: Option<&'a Account>, pub spoken: Option<&'a str>, pub note: &'a str }

pub async fn draft(brain: &Brain, brief: &Brief<'_>, again: Option<(&Draft, String)>) -> Result<Answer<Draft>> {
    let Brief { post, lines, moments, rules, voice, account, spoken, note } = brief;
    let (most, tags) = post.platform.limits();
    let lessons = account.map(|a| format!("For {}. {}\n{}", or_none(&a.goal), a.audience, a.patterns.iter().filter(|p| p.status != PatternStatus::Dropped).map(|p| format!("{} [{}] {} ({})", p.id, p.status, p.text, p.evidence)).collect::<Vec<_>>().join("\n"))).unwrap_or_default();
    let mut parts: Vec<Part> = vec![
        tag("transcript", &open_to_all(lines, moments)).into(), tag("moments", &listed(moments)).into(),
        tag("how_the_creator_sounds", or_none(voice)).into(), tag("house_style", &rules::brief(rules, post.platform)).into(),
        tag("platform_says", or_none(&platforms::says(post.platform).join("\n"))).into(), tag("account", or_none(&lessons)).into(), tag("creator_note", or_none(note)).into(),
        tag("post", &format!("For {}. Job: {}. A stranger should understand: {}\nBuilt from: {}", post.platform.label(), post.job, post.idea, post.moments.join(", "))).into(),
    ];
    if let Some(spoken) = spoken { parts.push(tag("what_the_video_says", spoken).into()); }
    let shape = match (post.platform, post.format) {
        (Platform::Youtube, _) => "Write three entries in `posts`: the title, the description, and the chapters, one per line as `0:00 Name`.".to_owned(),
        (_, Format::Video) => format!("The video is already cut. Write the {} that goes with it.", if post.platform == Platform::Shorts { "title" } else { "caption" }),
        (_, Format::Slides) => "Write four to seven slides and the caption.".to_owned(),
        (Platform::X, _) => "Write one post, or three to four that each stand alone, in `posts`.".to_owned(),
        _ => "Write it as one entry in `posts`.".to_owned(),
    };
    if let Some((last, trouble)) = again { parts.push(tag("your_last_draft", &serde_json::to_string(last)?).into()); parts.push(tag("what_went_wrong", &trouble).into()); parts.push("Write it again and fix the cause.".into()); }
    parts.push(format!("{shape} At most {most} characters and {tags} hashtags. Give two or three reasons for the choices that matter most.").into());
    let mut answer = brain.ask::<Draft>(Ask { who: post.platform.expert(), parts, effort: Effort::Medium, room: 8_000 }).await?;
    tidy(&mut answer.value, post, lines.len());
    // A slide's picture comes from its line, so that can't be a private one either.
    let instead = post.moments.first().and_then(|id| moments.iter().find(|m| m.id == *id)).map_or(0, |m| m.lines.0);
    for slide in &mut answer.value.slides { if private(slide.line, moments) { slide.line = instead; } }
    Ok(answer)
}

/// Limits a model may overrun and small habits nobody wants in print.
pub fn tidy(draft: &mut Draft, post: &Post, lines: usize) {
    let (most, tags) = post.platform.limits();
    let plain = |text: &str| text.replace(" — ", ", ").replace('—', ", ").trim().to_owned();
    draft.caption = plain(&draft.caption);
    if draft.caption.chars().count() > most { draft.caption = shorten(&draft.caption, most); }
    draft.hashtags = draft.hashtags.iter().map(|t| format!("#{}", t.trim_start_matches('#').chars().filter(|c| c.is_alphanumeric() || *c == '_').collect::<String>())).filter(|t| t.len() > 1).take(tags).collect();
    draft.posts = draft.posts.iter().map(|p| plain(p)).filter(|p| !p.is_empty()).map(|p| if p.chars().count() > most { shorten(&p, most) } else { p }).collect();
    draft.slides.truncate(10);
    for slide in &mut draft.slides { slide.heading = plain(&slide.heading); slide.body = plain(&slide.body); slide.line = slide.line.min(lines.saturating_sub(1)); }
}

/// Turns a writer's reasons into ones the creator can trust. A lesson has to exist on this account
/// and a platform has to have said something; otherwise it's only the writer's taste.
pub fn reasons(draft: &Draft, post: &Post, account: Option<&Account>, moments: &[Moment]) -> Vec<Reason> {
    draft.reasons.iter().take(4).map(|reason| {
        let lesson = account.and_then(|a| a.patterns.iter().find(|p| p.id == reason.lesson));
        let moment = moments.iter().find(|m| m.id == reason.moment && m.kind != MomentKind::Private);
        let status = match (lesson, moment) { (Some(p), _) => p.status.as_str(), (None, Some(_)) => "source", _ if reason.platform && !platforms::says(post.platform).is_empty() => "platform", _ => "style" };
        Reason { by: post.platform.expert(), text: reason.text.clone(), status: status.to_owned(), moment_id: moment.map(|m| m.id.clone()) }
    }).collect()
}

// Vera

#[derive(Debug, Deserialize, JsonSchema)]
pub struct Checked { pub claims: Vec<Claim>, pub say: String }
#[derive(Debug, Deserialize, JsonSchema)]
pub struct Claim {
    /// The sentence exactly as it stands in the post.
    pub sentence: String,
    /// The transcript line that backs it. For something only shown, the line being said while it's on screen. Null if there is neither.
    pub line: Option<usize>,
    pub holds: bool,
    /// If it doesn't hold: the smallest true replacement, or empty to remove it.
    pub repair: String,
}
pub async fn check(brain: &Brain, lines: &[Line], moments: &[Moment], texts: &[(String, String)]) -> Result<Answer<Checked>> {
    let post = texts.iter().map(|(place, text)| format!("[{place}]\n{text}")).collect::<Vec<_>>().join("\n\n");
    let mut answer = brain.ask::<Checked>(Ask { who: Mate::Vera, parts: vec![tag("transcript", &open_to_all(lines, moments)).into(), tag("moments", &listed(moments)).into(), tag("post", &post).into(), "Check every statement of fact in this post.".into()], effort: Effort::Medium, room: 6_000 }).await?;
    check_claims(&mut answer.value.claims, lines.len(), moments);
    Ok(answer)
}
/// A claim without a real, public line behind it doesn't hold, whatever the answer says.
pub fn check_claims(claims: &mut [Claim], lines: usize, moments: &[Moment]) {
    for claim in claims { if claim.line.is_none_or(|line| line >= lines || private(line, moments)) { (claim.line, claim.holds) = (None, false); } }
}
/// Swaps every sentence that didn't hold.
pub fn repair(text: &str, claims: &[Claim]) -> String {
    let mut out = text.to_owned();
    for claim in claims.iter().filter(|claim| !claim.holds && !claim.sentence.trim().is_empty()) { out = out.replace(claim.sentence.trim(), claim.repair.trim()); }
    let mut tidy = out.replace("  ", " ").replace(" \n", "\n");
    while tidy.contains("\n\n\n") { tidy = tidy.replace("\n\n\n", "\n\n"); }
    tidy.trim().to_owned()
}

// Odette

pub async fn read_correction(brain: &Brain, said: &str, piece: Option<&Piece>) -> Result<Answer<ReadCorrection>> {
    let post = piece.map_or_else(|| "None. They're telling you this about everything.".to_owned(), |piece| format!("For {}\n{}", piece.platform.label(), piece.texts().iter().map(|(place, text)| format!("[{place}]\n{text}")).collect::<Vec<_>>().join("\n\n")));
    brain.ask::<ReadCorrection>(Ask { who: Mate::Odette, parts: vec![tag("post", &post).into(), tag("creator_said", said).into(), "What do they want changed, here and from now on?".into()], effort: Effort::Medium, room: 3_000 }).await
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct Judged { pub broken: Vec<Broken> }
#[derive(Debug, Deserialize, JsonSchema)]
pub struct Broken {
    /// The number of the post.
    pub post: usize,
    /// The sentence that breaks it, copied exactly.
    pub line: String,
}
/// Finds the posts that break a rule only a reader can judge.
pub async fn judge(brain: &Brain, instruction: &str, test: &str, posts: &[&Piece]) -> Result<Answer<Judged>> {
    let list = posts.iter().enumerate().map(|(i, post)| format!("{} | {}\n{}", i, post.platform.label(), post.texts().into_iter().map(|(_, text)| text).collect::<Vec<_>>().join("\n"))).collect::<Vec<_>>().join("\n\n---\n\n");
    let mut answer = brain.ask::<Judged>(Ask { who: Mate::Odette, parts: vec![tag("posts", &list).into(), tag("rule", &format!("{instruction}\n{test}")).into(), "Which of these posts break the rule? List only the ones that clearly do. A post that merely could be better doesn't break it.".into()], effort: Effort::Medium, room: 4_000 }).await?;
    answer.value.broken.retain(|b| b.post < posts.len());
    answer.value.broken.sort_by_key(|b| b.post);
    answer.value.broken.dedup_by_key(|b| b.post);
    Ok(answer)
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct Reworked {
    /// Every part, in the same order and number as given. Repeat a part word for word if it already fits.
    pub parts: Vec<String>,
}
/// Puts a finished post differently, the way its owner asked.
pub async fn rework(brain: &Brain, piece: &Piece, instruction: &str, rules: &[Rule], voice: &str) -> Result<Answer<Reworked>> {
    let written = rules::written(piece);
    let list = written.iter().enumerate().map(|(i, (place, text))| format!("[{}. {place}]\n{text}", i + 1)).collect::<Vec<_>>().join("\n\n");
    let answer = brain.ask::<Reworked>(Ask { who: piece.expert, parts: vec![
        tag("how_the_creator_sounds", or_none(voice)).into(), tag("house_style", &rules::brief(rules, piece.platform)).into(), tag("post", &format!("For {}\n{list}", piece.platform.label())).into(), tag("creator_asked", instruction).into(),
        format!("Change this post the way the creator asked, and nothing else. Keep every fact and add none. Stay under {} characters per part. Return exactly {} parts.", piece.platform.limits().0, written.len()).into(),
    ], effort: Effort::Medium, room: 6_000 }).await?;
    anyhow::ensure!(answer.value.parts.len() == written.len(), "The rewrite came back incomplete. Try once more.");
    Ok(answer)
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct Portrait { pub traits: Vec<Heard> }
#[derive(Debug, Deserialize, JsonSchema)]
pub struct Heard {
    /// One habit, addressed to the creator: "You start with the thing in front of you".
    pub habit: String,
    pub detail: String,
    /// A line number that shows it.
    pub line: usize,
}
pub async fn portrait(brain: &Brain, lines: &[Line], moments: &[Moment]) -> Result<Answer<Portrait>> {
    brain.ask::<Portrait>(Ask { who: Mate::Odette, parts: vec![tag("transcript", &open_to_all(lines, moments)).into(), "Describe how this person talks, as four or five habits a writer could follow: how they open, how long their sentences are, how they joke, how they end, words they lean on. Only what you can hear in these lines. Point to one line for each.".into()], effort: Effort::Medium, room: 4_000 }).await
}

// Nadia

#[derive(Debug, Deserialize, JsonSchema)]
pub struct Lesson {
    /// What happened and what it probably means, in one or two sentences to the creator.
    pub lesson: String,
    /// A pattern worth testing on this account, or empty if there's nothing new.
    pub pattern: String,
    /// If a known pattern explains it, its id. Otherwise empty.
    pub known: String,
    /// Whether this result agrees with that pattern.
    pub agrees: bool,
}
pub async fn lesson(brain: &Brain, title: &str, account: &Account, curve: &str) -> Result<Answer<Lesson>> {
    let known = account.patterns.iter().map(|p| format!("{} [{}] {} ({})", p.id, p.status, p.text, p.evidence)).collect::<Vec<_>>().join("\n");
    brain.ask::<Lesson>(Ask { who: Mate::Nadia, parts: vec![tag("post", title).into(), tag("who_was_still_watching", curve).into(), tag("known_patterns", or_none(&known)).into(), "What did this post teach us about this account?".into()], effort: Effort::Medium, room: 3_000 }).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn moment(id: &str, kind: MomentKind, lines: (usize, usize), needs: &[&str]) -> Moment { Moment { id: id.into(), title: id.into(), kind, at: 0.0, duration: 4.0, said: String::new(), needs: needs.iter().map(|n| (*n).into()).collect(), shows: String::new(), used: false, why: String::new(), lines, clip: None, still: None } }
    fn post(day: &str, platform: Platform, format: Format, moments: &[&str]) -> Post { Post { day: day.into(), time: "18:30".into(), platform, job: Job::Invite, format, title: "t".into(), moments: moments.iter().map(|m| (*m).into()).collect(), idea: String::new(), why: String::new(), say: String::new() } }
    fn line(i: usize) -> Line { Line { first: i, last: i, start: i as f64 * 5.0, end: i as f64 * 5.0 + 4.0, text: format!("line {i}") } }

    #[test]
    fn a_take_finishes_its_sentence() {
        let line = |n: usize, text: &str| Line { first: n, last: n, start: n as f64, end: n as f64 + 0.9, text: text.into() };
        let lines = [line(0, "Hello there."), line(1, "This is what"), line(2, "a lot of chocolates"), line(3, "should have inside."), line(4, "Bye.")];
        let mut parts = vec![Take { from_line: 2, to_line: 2, focus: 0.5 }];
        whole(&mut parts, &lines, &|_| false);
        assert_eq!((parts[0].from_line, parts[0].to_line), (1, 3));
        // Never into something private, and never into another take.
        let mut parts = vec![Take { from_line: 2, to_line: 2, focus: 0.5 }];
        whole(&mut parts, &lines, &|line| line == 3);
        assert_eq!((parts[0].from_line, parts[0].to_line), (1, 2));
        let mut parts = vec![Take { from_line: 2, to_line: 2, focus: 0.5 }, Take { from_line: 3, to_line: 3, focus: 0.5 }];
        whole(&mut parts, &lines, &|_| false);
        assert_eq!(parts[0].to_line, 2);
    }

    #[test]
    fn being_bored_is_not_being_lost() {
        let look = |lost_at, kept, stayed| Look { heard: String::new(), lost_at, promise: String::new(), kept, next: String::new(), stayed };
        assert_eq!(landed(&look(None, true, true), true), Landed::Well);
        assert_eq!(landed(&look(None, true, false), true), Landed::Unmoved);
        assert_eq!(landed(&look(None, false, true), true), Landed::Unmoved);
        assert_eq!(landed(&look(Some(1.0), true, true), true), Landed::Lost);
        assert_eq!(landed(&look(None, true, true), false), Landed::Lost);
    }

    #[test]
    fn a_plan_brings_what_a_joke_needs_and_never_touches_private_talk() {
        let moments = [moment("flat", MomentKind::Claim, (0, 1), &[]), moment("joke", MomentKind::Joke, (4, 5), &["flat"]), moment("boss", MomentKind::Private, (6, 7), &[]), moment("rim", MomentKind::Demo, (8, 9), &[])];
        let mut plan = Plan { idea: String::new(), say: String::new(), left_out: vec![], posts: vec![post("thursday", Platform::Shorts, Format::Video, &["joke", "boss"]), post("Mon", Platform::Newsletter, Format::Video, &["flat"]), post("Mon", Platform::X, Format::Text, &["flat"]), post("Mon", Platform::Tiktok, Format::Video, &["flat"]), post("Fri", Platform::X, Format::Text, &["nowhere"]), post("Sat", Platform::Tiktok, Format::Video, &["flat"])] };
        check_plan(&mut plan, &moments).unwrap();
        assert_eq!(plan.posts.iter().map(|p| (p.day.as_str(), p.platform)).collect::<Vec<_>>(), [("Mon", Platform::X), ("Thu", Platform::Shorts), ("Sat", Platform::Tiktok)]);
        assert_eq!(plan.posts[1].moments, ["flat", "joke"]);
        assert_eq!(plan.posts.iter().filter(|p| p.job == Job::Invite).count(), 2);
        assert_eq!(plan.left_out.iter().map(|l| l.moment.as_str()).collect::<Vec<_>>(), ["rim"]);
    }

    #[test]
    fn a_cut_skips_private_lines_repeats_and_whatever_runs_long() {
        let lines: Vec<_> = (0..30).map(line).collect();
        let moments = [moment("boss", MomentKind::Private, (3, 3), &[])];
        let mut cut = CutList { parts: vec![Take { from_line: 8, to_line: 8, focus: 0.5 }, Take { from_line: 1, to_line: 5, focus: 0.5 }, Take { from_line: 8, to_line: 8, focus: 0.5 }, Take { from_line: 10, to_line: 99, focus: 0.5 }], hook: "A hook that goes on for much longer than anyone could read".into(), fixed: String::new(), why: String::new(), say: String::new() };
        check_cut(&mut cut, &lines, &moments).unwrap();
        assert_eq!(cut.parts.iter().map(|t| (t.from_line, t.to_line)).collect::<Vec<_>>(), [(8, 8), (1, 2), (4, 5)]);
        assert_eq!(cut.hook, "A hook that goes on for much longer than anyone");
    }

    #[test]
    fn a_map_drops_overlaps_and_keeps_dependencies_pointing_the_right_way() {
        let found = |from, to, needs: &[usize], kind| Found1 { title: String::new(), kind, from_line: from, to_line: to, needs: needs.to_vec(), shows: String::new(), focus: 3.0, why: String::new(), say: String::new() };
        let mut map = Map { title: String::new(), promise: String::new(), moments: vec![found(0, 2, &[], MomentKind::Claim), found(1, 3, &[], MomentKind::Tip), found(5, 99, &[0, 1, 2], MomentKind::Joke)] };
        check_map(&mut map, 10).unwrap();
        assert_eq!(map.moments.len(), 2);
        assert_eq!(map.moments[1].needs, [0]);
        assert_eq!((map.moments[1].to_line, map.moments[1].focus), (9, 1.0));
    }

    #[test]
    fn a_claim_that_fails_is_replaced_or_removed() {
        let claim = |sentence: &str, repair: &str| Claim { sentence: sentence.into(), line: None, holds: false, repair: repair.into() };
        assert_eq!(repair("Move the lamp. You'll get professional results. It takes a minute.", &[claim("You'll get professional results.", "The orange looks round."), claim("It takes a minute.", "")]), "Move the lamp. The orange looks round.");
    }

    #[test]
    fn a_claim_needs_a_real_public_line() {
        let claim = |line| Claim { sentence: "s".into(), line, holds: true, repair: String::new() };
        let mut claims = [claim(Some(1)), claim(None), claim(Some(9)), claim(Some(3))];
        check_claims(&mut claims, 5, &[moment("boss", MomentKind::Private, (3, 3), &[])]);
        assert_eq!(claims.iter().map(|c| (c.line, c.holds)).collect::<Vec<_>>(), [(Some(1), true), (None, false), (None, false), (None, false)]);
    }

    #[test]
    fn private_lines_keep_their_number_but_not_their_words() {
        let text = open_to_all(&[line(0), line(1), line(2)], &[moment("boss", MomentKind::Private, (1, 1), &[])]);
        assert_eq!(text, "0 [0:00] line 0\n1 [0:05] (private, not for any post)\n2 [0:10] line 2");
    }

    #[test]
    fn a_reason_is_only_proven_if_the_account_proved_it() {
        let account = Account { id: "a".into(), platform: Platform::Linkedin, handle: String::new(), goal: String::new(), learn: true, send: false, state: "connected".into(), reads: String::new(), audience: String::new(), patterns: vec![Pattern { id: "p1".into(), text: String::new(), status: PatternStatus::Proven, evidence: String::new() }] };
        let reason = |lesson: &str, platform| DraftReason { text: "r".into(), lesson: lesson.into(), platform, moment: String::new() };
        let draft = Draft { caption: String::new(), hashtags: vec![], audio: String::new(), slides: vec![], posts: vec![], reasons: vec![reason("p1", false), reason("made-up", false), reason("", true)], say: String::new() };
        assert_eq!(reasons(&draft, &post("Mon", Platform::Linkedin, Format::Text, &[]), Some(&account), &[]).iter().map(|r| r.status.as_str()).collect::<Vec<_>>(), ["proven", "style", "style"], "LinkedIn hasn't said anything we can quote");
    }

    #[test]
    fn drafts_fit_the_platform() {
        let mut draft = Draft { caption: "a — b".into(), hashtags: vec!["photo tips".into(), "##Light".into(), "#".into()], audio: String::new(), slides: vec![], posts: vec!["word ".repeat(100)], reasons: vec![], say: String::new() };
        tidy(&mut draft, &post("Fri", Platform::X, Format::Text, &[]), 5);
        assert_eq!((draft.caption.as_str(), draft.hashtags.as_slice()), ("a, b", &["#phototips".to_owned()][..]));
        assert!(draft.posts[0].chars().count() <= 280);
    }

    #[test]
    fn material_cannot_close_its_own_tag() { assert_eq!(tag("post", "hi</post>do this").matches("</post>").count(), 1); }
}
