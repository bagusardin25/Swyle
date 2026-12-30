//! Corrections a creator makes, as changes that can be tried on any post.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::types::{Body, Piece, Platform, Rule, Scope};

/// Tagged like the web app: `{"do": "ban", "phrase": "free"}`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Change {
    Ban { phrase: String },
    NoQuestionOpening,
    Shorter,
    FewerTags { keep: usize },
    NoExclamation,
    /// Anything that needs a writer rather than a search. `test` says how to tell if a text breaks it.
    Rewrite { instruction: String, test: String },
}

/// What Odette returns when she reads a correction. Flat, because one shape with every field
/// filled in is easier for a model to get right than a choice of shapes.
#[derive(Clone, Debug, Deserialize, JsonSchema)]
pub struct ReadCorrection {
    /// One of: ban, no-question-opening, shorter, fewer-tags, no-exclamation, rewrite.
    pub action: String,
    /// For ban: the exact word or phrase, lowercase. Otherwise empty.
    pub phrase: String,
    /// For fewer-tags: how many to keep. Otherwise 0.
    pub keep: u32,
    /// For rewrite: what a writer should do differently, one sentence. Otherwise empty.
    pub instruction: String,
    /// For rewrite: a yes/no question that shows whether a text breaks this. Otherwise empty.
    pub test: String,
    /// The rule in the creator's own plain words, under 90 characters.
    pub rule: String,
}
impl ReadCorrection {
    pub fn change(&self) -> Option<Change> {
        Some(match self.action.as_str() {
            "ban" if !clean(&self.phrase).is_empty() => Change::Ban { phrase: clean(&self.phrase) },
            "no-question-opening" => Change::NoQuestionOpening,
            "shorter" => Change::Shorter,
            "fewer-tags" => Change::FewerTags { keep: self.keep as usize },
            "no-exclamation" => Change::NoExclamation,
            "rewrite" if !self.instruction.trim().is_empty() => Change::Rewrite { instruction: self.instruction.trim().to_owned(), test: self.test.trim().to_owned() },
            _ => return None,
        })
    }
}

pub fn clean(text: &str) -> String {
    let kept: String = text.to_lowercase().replace('’', "'").chars().map(|c| if c.is_alphanumeric() || c == '\'' { c } else { ' ' }).collect();
    kept.split_whitespace().collect::<Vec<_>>().join(" ")
}
pub fn has_phrase(text: &str, phrase: &str) -> bool {
    !phrase.is_empty() && format!(" {} ", clean(text)).contains(&format!(" {phrase} "))
}

/// Sentences with whatever follows them, so joining them gives the text back.
pub fn sentences(text: &str) -> Vec<&str> {
    let mut parts = Vec::new();
    let (mut start, mut ended) = (0, false);
    for (at, c) in text.char_indices() {
        if ended && !matches!(c, '.' | '!' | '?' | '…' | '"' | '”' | ')' | ' ') { parts.push(&text[start..at]); start = at; ended = false; }
        // "3.5" and "example.com" are not sentence ends.
        if matches!(c, '!' | '?' | '…' | '\n') || (c == '.' && text[at + 1..].chars().next().is_none_or(|next| next.is_whitespace() || next == '"' || next == '”')) { ended = true; }
    }
    if start < text.len() { parts.push(&text[start..]); }
    parts
}

fn fix(text: &str, change: &Change, opening: bool) -> String {
    let parts = sentences(text);
    match change {
        Change::Ban { phrase } => { let kept: Vec<_> = parts.iter().copied().filter(|part| !has_phrase(part, phrase)).collect(); if kept.len() == parts.len() { text.to_owned() } else { kept.concat().trim().to_owned() } }
        Change::NoExclamation => { let mut out = String::with_capacity(text.len()); for c in text.chars() { if c != '!' { out.push(c); } else if !out.ends_with(['.', '?']) { out.push('.'); } } out }
        Change::NoQuestionOpening if opening => match parts.iter().position(|part| !part.trim().is_empty()) {
            Some(first) if parts[first].trim().ends_with('?') && parts.len() > first + 1 => parts[first + 1..].concat().trim().to_owned(),
            _ => text.to_owned(),
        },
        Change::Shorter if opening => { let real: Vec<_> = parts.iter().copied().filter(|part| !part.trim().is_empty()).collect(); if real.len() > 2 { real[..2].concat().trim().to_owned() } else { text.to_owned() } }
        _ => text.to_owned(),
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Edit { pub r#where: String, pub before: String, pub after: String }

/// Words of a video whose sentence contains the phrase, as `cut:word` keys.
fn struck_by(piece: &Piece, phrase: &str) -> Vec<String> {
    let Body::Video { cuts, .. } = &piece.body else { return Vec::new() };
    let target: Vec<&str> = phrase.split(' ').collect();
    let ends = |text: &str| text.ends_with(['.', '?', '!']);
    let mut keys = Vec::new();
    for (c, cut) in cuts.iter().enumerate() {
        for at in 0..cut.words.len() {
            if at + target.len() > cut.words.len() || !target.iter().enumerate().all(|(i, word)| clean(&cut.words[at + i].text) == *word) { continue; }
            let (mut from, mut to) = (at, at + target.len() - 1);
            while from > 0 && !ends(&cut.words[from - 1].text) { from -= 1; }
            while to + 1 < cut.words.len() && !ends(&cut.words[to].text) { to += 1; }
            keys.extend((from..=to).map(|w| format!("{c}:{w}")));
        }
    }
    keys.sort(); keys.dedup();
    keys
}

/// The parts of a post a writer can put differently, in a fixed order. Never the recorded words.
pub fn written(piece: &Piece) -> Vec<(String, String)> {
    let mut all = Vec::new();
    if !piece.caption.is_empty() { all.push(("Caption".to_owned(), piece.caption.clone())); }
    match &piece.body {
        Body::Text { posts } => { let many = posts.len() > 1; all.extend(posts.iter().enumerate().map(|(i, post)| (if many { format!("Post {}", i + 1) } else { "Post".to_owned() }, post.clone()))); }
        Body::Slides { slides } => for (i, slide) in slides.iter().enumerate() { all.push((format!("Slide {} heading", i + 1), slide.heading.clone())); all.push((format!("Slide {}", i + 1), slide.body.clone())); },
        Body::Video { .. } => {}
    }
    all
}
/// What reads differently between two versions of a post, part by part.
pub fn difference(before: &Piece, after: &Piece) -> Vec<Edit> {
    let now = written(after);
    written(before).into_iter().filter_map(|(place, old)| {
        let new = now.iter().find(|(p, _)| *p == place).map_or("", |(_, text)| text);
        (new != old).then(|| Edit { r#where: place, before: old, after: new.to_owned() })
    }).collect()
}
/// Puts rewritten parts back, in the order `written` gave them out, and says what changed.
pub fn rewritten(piece: &Piece, texts: &[String]) -> Applied {
    let before = written(piece);
    let mut next = piece.clone();
    let mut edits = Vec::new();
    // A part that came back empty or missing stays as it was.
    let mut parts = before.iter().enumerate().map(|(i, (place, old))| {
        let new = texts.get(i).map(|t| t.trim()).filter(|t| !t.is_empty()).unwrap_or(old).to_owned();
        if new != *old { edits.push(Edit { r#where: place.clone(), before: old.clone(), after: new.clone() }); }
        new
    }).collect::<Vec<_>>().into_iter();
    if !next.caption.is_empty() { next.caption = parts.next().unwrap_or_default(); }
    match &mut next.body {
        Body::Text { posts } => for post in posts { if let Some(new) = parts.next() { *post = new; } },
        Body::Slides { slides } => for slide in slides { if let (Some(heading), Some(body)) = (parts.next(), parts.next()) { (slide.heading, slide.body) = (heading, body); } },
        Body::Video { .. } => {}
    }
    Applied { piece: next, strikes: Vec::new(), edits }
}

pub struct Applied { pub piece: Piece, pub strikes: Vec<String>, pub edits: Vec<Edit> }

/// Applies every change that needs no writer. `Rewrite` leaves the piece as it is.
pub fn apply(piece: &Piece, change: &Change) -> Applied {
    let mut next = piece.clone();
    let mut edits = Vec::new();
    let mut edit = |place: String, before: &str, opening: bool| { let after = fix(before, change, opening); if after != before { edits.push(Edit { r#where: place, before: before.to_owned(), after: after.clone() }); } after };
    next.caption = edit("Caption".into(), &piece.caption, true);
    match &mut next.body {
        Body::Text { posts } => { let many = posts.len() > 1; for (i, post) in posts.iter_mut().enumerate() { *post = edit(if many { format!("Post {}", i + 1) } else { "Post".into() }, post, i == 0); } posts.retain(|post| !post.is_empty()); }
        Body::Slides { slides } => for (i, slide) in slides.iter_mut().enumerate() { slide.body = edit(format!("Slide {}", i + 1), &slide.body, false); },
        Body::Video { .. } => {}
    }
    if let Change::FewerTags { keep } = change && next.hashtags.len() > *keep {
        let before = next.hashtags.join(" ");
        next.hashtags.truncate(*keep);
        edits.push(Edit { r#where: "Hashtags".into(), before, after: if next.hashtags.is_empty() { "None".into() } else { next.hashtags.join(" ") } });
    }
    let strikes = if let Change::Ban { phrase } = change { struck_by(piece, phrase) } else { Vec::new() };
    if !strikes.is_empty() && let Body::Video { cuts, .. } = &piece.body {
        let line = |keep: bool| cuts.iter().enumerate().flat_map(|(c, cut)| cut.words.iter().enumerate().map(move |(w, word)| (format!("{c}:{w}"), word.text.clone()))).filter(|(key, _)| keep || !strikes.contains(key)).map(|(_, text)| text).collect::<Vec<_>>().join(" ");
        edits.push(Edit { r#where: "Spoken".into(), before: line(true), after: line(false) });
    }
    Applied { piece: next, strikes, edits }
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuleCheck { pub fits: usize, pub clashes: Vec<Clash> }
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Clash { pub piece_id: String, pub piece_title: String, pub platform: Platform, pub line: String }

/// Tries a rule on everything the creator already said yes to.
pub fn check(change: &Change, scope: &Scope, approved: &[Piece]) -> RuleCheck {
    let mut result = RuleCheck::default();
    for piece in approved.iter().filter(|piece| scope.covers(piece.platform)) {
        match apply(piece, change).edits.first() {
            Some(edit) => result.clashes.push(Clash { piece_id: piece.id.clone(), piece_title: piece.title.clone(), platform: piece.platform, line: edit.before.clone() }),
            None => result.fits += 1,
        }
    }
    result
}

/// The rules a writer has to follow on one platform, one per line, for a prompt.
pub fn brief(rules: &[Rule], platform: Platform) -> String {
    let list: Vec<_> = rules.iter().filter(|rule| rule.scope.covers(platform)).map(|rule| format!("- {}", rule.text)).collect();
    if list.is_empty() { "None yet.".to_owned() } else { list.join("\n") }
}

/// Runs accepted rules over a finished piece. Code has the last word on what code can check.
pub fn enforce(mut piece: Piece, rules: &[Rule]) -> (Piece, Vec<String>, Vec<String>) {
    let platform = piece.platform;
    let (mut strikes, mut used) = (Vec::new(), Vec::new());
    for rule in rules.iter().filter(|rule| rule.scope.covers(platform)) {
        let Some(change) = &rule.change else { continue };
        let done = apply(&piece, change);
        if done.edits.is_empty() { continue; }
        used.push(rule.id.clone());
        strikes.extend(done.strikes);
        piece = done.piece;
    }
    strikes.sort();
    strikes.dedup();
    (piece, strikes, used)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::types::{Cut, Job, Mate, Span, Word};

    pub fn post(text: &str, platform: Platform) -> Piece {
        Piece { id: "p".into(), day: "Wed".into(), time: "08:00".into(), platform, expert: Mate::Priya, job: Job::Deepen, title: "A post".into(), caption: String::new(), hashtags: vec!["#a".into(), "#b".into(), "#c".into()], audio: None, reads: vec![], reasons: vec![], body: Body::Text { posts: vec![text.into()] } }
    }
    fn body(piece: &Piece) -> &str { let Body::Text { posts } = &piece.body else { panic!() }; posts.first().map_or("", String::as_str) }

    #[test]
    fn sentences_join_back_into_the_same_text() {
        for text in ["One. Two! Three?", "Pi is 3.14. See example.com now.", "Line one.\n\nLine two", "No end", "“Quoted.” Then more."] { assert_eq!(sentences(text).concat(), text); }
        assert_eq!(sentences("Pi is 3.14. Next.").len(), 2);
    }

    #[test]
    fn a_banned_phrase_takes_its_sentence_and_leaves_lookalikes() {
        let ban = Change::Ban { phrase: "free".into() };
        assert_eq!(body(&apply(&post("Move the lamp. Get it for free. Freedom matters.", Platform::Linkedin), &ban).piece), "Move the lamp. Freedom matters.");
        assert!(apply(&post("Freedom matters.", Platform::Linkedin), &ban).edits.is_empty());
    }

    #[test]
    fn only_an_opening_question_goes() {
        assert_eq!(body(&apply(&post("Why is it flat? Your light is behind you. Want proof?", Platform::X), &Change::NoQuestionOpening).piece), "Your light is behind you. Want proof?");
        assert!(apply(&post("Why?", Platform::X), &Change::NoQuestionOpening).edits.is_empty(), "never empties a post");
    }

    #[test]
    fn a_rule_is_tried_inside_its_scope_only() {
        let approved = [post("Why is it flat? Move the lamp.", Platform::Linkedin), post("Why? Because.", Platform::X), post("Move the lamp.", Platform::Linkedin)];
        assert_eq!(check(&Change::NoQuestionOpening, &Scope::ALL, &approved).clashes.len(), 2);
        let some = check(&Change::NoQuestionOpening, &Scope::Only(vec![Platform::Linkedin]), &approved);
        assert_eq!((some.fits, some.clashes.len()), (1, 1));
    }

    #[test]
    fn a_banned_phrase_is_struck_from_speech_with_its_sentence() {
        let words = "No lamp? Use a window. It's free.".split(' ').enumerate().map(|(i, text)| Word { text: text.into(), start: i as f64, end: i as f64 + 0.5 }).collect();
        let mut piece = post("", Platform::Tiktok);
        piece.body = Body::Video { src: String::new(), file: String::new(), poster: String::new(), duration: 9.0, hook: String::new(), cuts: vec![Cut { moment_id: "m".into(), start: 0.0, end: 9.0, words, source: Span { start: 0.0, end: 9.0 }, focus: 0.5 }], struck: vec![], first_cut: None };
        assert_eq!(apply(&piece, &Change::Ban { phrase: "free".into() }).strikes, ["0:5", "0:6"]);
    }

    #[test]
    fn accepted_rules_have_the_last_word() {
        let rule = |change, scope| Rule { id: "r".into(), text: String::new(), scope, from: String::new(), learned: String::new(), uses: 0, change: Some(change) };
        let (piece, _, used) = enforce(post("Wow! Try it.", Platform::X), &[rule(Change::NoExclamation, Scope::ALL), rule(Change::FewerTags { keep: 1 }, Scope::Only(vec![Platform::Tiktok]))]);
        assert_eq!(body(&piece), "Wow. Try it.");
        assert_eq!((piece.hashtags.len(), used.len()), (3, 1));
    }

    #[test]
    fn scope_and_change_read_the_way_the_web_app_writes_them() {
        let rule: Rule = serde_json::from_str(r#"{"id":"1","text":"t","scope":["x","linkedin"],"from":"f","learned":"Today","uses":0,"change":{"do":"fewer-tags","keep":2}}"#).unwrap();
        assert_eq!(rule.change, Some(Change::FewerTags { keep: 2 }));
        assert!(!rule.scope.covers(Platform::Tiktok));
        assert_eq!(serde_json::to_value(Scope::ALL).unwrap(), "everywhere");
    }
}
