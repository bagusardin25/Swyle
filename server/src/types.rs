//! Shapes shared with the web app. Field names match `web/lib/types.ts`.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

macro_rules! names {
    ($(#[$meta:meta])* $name:ident { $($variant:ident = $text:literal),+ $(,)? }) => {
        $(#[$meta])*
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize, JsonSchema)]
        pub enum $name { $(#[serde(rename = $text)] $variant),+ }
        impl $name {
            pub const ALL: &'static [$name] = &[$($name::$variant),+];
            pub fn as_str(self) -> &'static str { match self { $($name::$variant => $text),+ } }
        }
        impl std::str::FromStr for $name {
            type Err = String;
            fn from_str(text: &str) -> Result<Self, String> {
                match text { $($text => Ok($name::$variant),)+ other => Err(format!("unknown {}: {other}", stringify!($name))) }
            }
        }
        impl std::fmt::Display for $name { fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str(self.as_str()) } }
    };
}

names!(Platform { Tiktok = "tiktok", Instagram = "instagram", Shorts = "shorts", Linkedin = "linkedin", X = "x", Newsletter = "newsletter", Youtube = "youtube" });
names!(Mate { Mara = "mara", Idris = "idris", Juno = "juno", Sam = "sam", Vera = "vera", Odette = "odette", Nadia = "nadia", Kiki = "kiki", Lune = "lune", Theo = "theo", Priya = "priya", Dex = "dex" });
names!(Job { Reach = "reach", Deepen = "deepen", Invite = "invite" });
names!(MomentKind { Claim = "claim", Demo = "demo", Story = "story", Joke = "joke", Tip = "tip", Private = "private" });
names!(Review { Waiting = "waiting", Approved = "approved", Sent = "sent" });
names!(EventKind { Found = "found", Decided = "decided", SentBack = "sent-back", Fixed = "fixed", Asked = "asked", Done = "done" });
names!(PatternStatus { Platform = "platform", Proven = "proven", Testing = "testing", Dropped = "dropped" });

impl Platform {
    /// Who speaks for this platform.
    pub fn expert(self) -> Mate {
        match self {
            Platform::Tiktok => Mate::Kiki,
            Platform::Instagram => Mate::Lune,
            Platform::Shorts | Platform::Youtube => Mate::Theo,
            Platform::Linkedin | Platform::Newsletter => Mate::Priya,
            Platform::X => Mate::Dex,
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Platform::Tiktok => "TikTok",
            Platform::Instagram => "Instagram",
            Platform::Shorts => "YouTube Shorts",
            Platform::Linkedin => "LinkedIn",
            Platform::X => "X",
            Platform::Newsletter => "Newsletter",
            Platform::Youtube => "YouTube",
        }
    }
    /// The longest caption the platform accepts, and the most hashtags worth using.
    pub fn limits(self) -> (usize, usize) {
        match self {
            Platform::Tiktok | Platform::Instagram => (2200, 5),
            Platform::Shorts => (100, 3),
            Platform::Linkedin => (3000, 3),
            Platform::X => (280, 1),
            Platform::Newsletter => (5000, 0),
            Platform::Youtube => (5000, 3),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Word {
    pub text: String,
    pub start: f64,
    pub end: f64,
}

/// A stretch of the source that starts and ends in a pause.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Line {
    pub first: usize,
    pub last: usize,
    pub start: f64,
    pub end: f64,
    pub text: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Moment {
    pub id: String,
    pub title: String,
    pub kind: MomentKind,
    pub at: f64,
    pub duration: f64,
    pub said: String,
    pub needs: Vec<String>,
    pub shows: String,
    pub used: bool,
    pub why: String,
    /// Line numbers in the transcript, first and last.
    pub lines: (usize, usize),
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub still: Option<String>,
}

/// One stretch of the source placed on a post's own timeline.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cut {
    pub moment_id: String,
    pub start: f64,
    pub end: f64,
    pub words: Vec<Word>,
    pub source: Span,
    /// Where the important thing is, from 0 (left) to 1 (right).
    pub focus: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Span {
    pub start: f64,
    pub end: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StrangerRead {
    pub version: u32,
    pub heard: String,
    pub lost_at: Option<f64>,
    pub promise: String,
    pub next: String,
    pub verdict: Verdict,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fix: Option<Fix>,
}
names!(Verdict { Lost = "lost", Clear = "clear" });

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Fix {
    pub by: Mate,
    pub what: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reason {
    pub by: Mate,
    pub text: String,
    /// `platform`, `proven`, `testing`, `dropped`, `style` or `source`.
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub moment_id: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Slide {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
    /// The finished slide with its words, ready to upload.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    pub heading: String,
    pub body: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FirstCut {
    pub src: String,
    pub poster: String,
    pub duration: f64,
    pub cuts: Vec<Cut>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Body {
    Video {
        src: String,
        file: String,
        poster: String,
        duration: f64,
        hook: String,
        cuts: Vec<Cut>,
        /// The words `file` was made without. Different from the post's own strikes means it's out of date.
        #[serde(default)]
        struck: Vec<String>,
        #[serde(rename = "firstCut", skip_serializing_if = "Option::is_none")]
        first_cut: Option<Box<FirstCut>>,
    },
    Slides { slides: Vec<Slide> },
    Text { posts: Vec<String> },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Piece {
    pub id: String,
    pub day: String,
    pub time: String,
    pub platform: Platform,
    pub expert: Mate,
    pub job: Job,
    pub title: String,
    pub caption: String,
    pub hashtags: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio: Option<String>,
    pub reads: Vec<StrangerRead>,
    pub reasons: Vec<Reason>,
    #[serde(flatten)]
    pub body: Body,
}

impl Piece {
    /// Every sentence a reader sees or hears, for checking rules and sources.
    pub fn texts(&self) -> Vec<(String, String)> {
        let mut all = Vec::new();
        if !self.caption.is_empty() { all.push(("Caption".to_owned(), self.caption.clone())); }
        match &self.body {
            Body::Text { posts } => {
                let many = posts.len() > 1;
                all.extend(posts.iter().enumerate().map(|(i, post)| (if many { format!("Post {}", i + 1) } else { "Post".to_owned() }, post.clone())));
            }
            Body::Slides { slides } => all.extend(slides.iter().enumerate().map(|(i, slide)| (format!("Slide {}", i + 1), format!("{}. {}", slide.heading, slide.body)))),
            Body::Video { cuts, hook, .. } => {
                all.push(("Hook".to_owned(), hook.clone()));
                all.push(("Spoken".to_owned(), cuts.iter().flat_map(|cut| cut.words.iter().map(|word| word.text.as_str())).collect::<Vec<_>>().join(" ")));
            }
        }
        all
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Scope {
    Everywhere(Everywhere),
    Only(Vec<Platform>),
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Everywhere {
    #[serde(rename = "everywhere")]
    Everywhere,
}
impl Scope {
    pub const ALL: Scope = Scope::Everywhere(Everywhere::Everywhere);
    pub fn covers(&self, platform: Platform) -> bool {
        match self { Scope::Everywhere(_) => true, Scope::Only(list) => list.contains(&platform) }
    }
    pub fn describe(&self) -> String {
        match self { Scope::Everywhere(_) => "everywhere".to_owned(), Scope::Only(list) => list.iter().map(|p| p.label()).collect::<Vec<_>>().join(", ") }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Rule {
    pub id: String,
    pub text: String,
    pub scope: Scope,
    pub from: String,
    pub learned: String,
    pub uses: i32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub change: Option<crate::rules::Change>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamEvent {
    pub at: f64,
    pub by: Mate,
    pub kind: EventKind,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub moment_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub piece_id: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Pattern {
    pub id: String,
    pub text: String,
    pub status: PatternStatus,
    pub evidence: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Account {
    pub id: String,
    pub platform: Platform,
    pub handle: String,
    pub goal: String,
    pub learn: bool,
    pub send: bool,
    pub state: String,
    pub reads: String,
    pub audience: String,
    pub patterns: Vec<Pattern>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub piece_id: String,
    pub account_id: String,
    pub title: String,
    pub source: String,
    pub retention: Vec<f64>,
    pub words: Vec<Word>,
    pub drop: Drop,
    pub sam_guess: f64,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Drop {
    pub at: f64,
    pub said: String,
    pub lesson: String,
}
