//! One whole working day with a real video, a real database and real renders. Only Claude and the
//! creator's Mind are stand-ins. Needs TEST_DATABASE_URL and FFMPEG_PATH; without them it says so and passes.

use std::{collections::HashMap, path::{Path, PathBuf}, process::Command, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}}, time::Duration};

use anthropic::{Client, transport::{Body as Wire, TransportError, client_fn}};
use anyhow::Result;
use axum::{body::Body as Page, http::{Request, StatusCode}};
use futures::future::BoxFuture;
use http_body_util::BodyExt;
use reqwest::Method;
use serde_json::{Value, json};
use tower::ServiceExt;

use swyle_server::{api, brain::Brain, media::{ffmpeg::Ffmpeg, slides, speech::{Heard, Listener}}, mind::{Mind, Settings}, minds::{Line, Minds, Refused}, store::Store, studio::{News, Studio}, types::*};

const ORDER: [&str; 8] = ["flat", "setup", "sweep", "rim", "soft", "passport", "ceiling", "window"];
fn root() -> PathBuf { Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_owned() }
fn read(name: &str) -> Value { serde_json::from_str(&std::fs::read_to_string(root().join("web/lib").join(name)).unwrap()).unwrap() }

/// Says the sample video's words at the times they are really spoken.
struct Script(Vec<Word>);
impl Listener for Script { fn listen(&self, sound: &[f32], heard: Heard) -> Result<Vec<Word>> { for step in 1..=10 { if std::env::var("SLOW_EARS").is_ok() { std::thread::sleep(Duration::from_secs(2)); heard(f64::from(step) / 10.0); } } heard(0.5); assert!(sound.len() > 16_000 * 30, "the soundtrack should reach the listener"); Ok(self.0.clone()) } }
fn script() -> Vec<Word> {
    let (timing, lengths) = (read("sample-timing.json"), read("sample-lengths.json"));
    let mut at = 0.0;
    ORDER.iter().flat_map(|key| {
        let words: Vec<Word> = timing[*key]["words"].as_array().unwrap().iter().map(|w| Word { text: w["text"].as_str().unwrap().into(), start: at + 0.12 + w["start"].as_f64().unwrap(), end: at + 0.12 + w["end"].as_f64().unwrap() }).collect();
        at += lengths[*key].as_f64().unwrap();
        words
    }).collect()
}

/// A Mind that plans like a good showrunner and confirms what it's told. `away` makes it unreachable.
#[derive(Default)]
struct Colleague { rows: Mutex<Vec<Value>>, away: AtomicBool }
impl Colleague {
    fn heard(&self) -> Vec<String> { self.rows.lock().unwrap().iter().filter(|row| row["senderType"] == 1).map(|row| row["messageText"].as_str().unwrap().to_owned()).collect() }
}
impl Line for Colleague {
    fn call(&self, _: Method, path: String, body: Option<Value>) -> BoxFuture<'_, Result<Value, Refused>> {
        if self.away.load(Ordering::SeqCst) { return Box::pin(async { Err(Refused { status: 500, message: "down for a moment".into() }) }); }
        let mut rows = self.rows.lock().unwrap();
        let answer = if path.ends_with("/credits") { json!({ "swarm": 100 }) }
        else if path.starts_with("/v1/messaging/histories") { Value::Array(rows.iter().rev().take(50).cloned().collect()) }
        else if path == "/v1/messaging/message" {
            let text = body.unwrap()["messageText"].as_str().unwrap().to_owned();
            let mut said = if text.contains("<changes>") { json!({ "done": text.lines().filter(|line| line.starts_with("REMEMBER [") || line.starts_with("FORGET [")).map(|line| line.split(['[', ']']).nth(1).unwrap()).collect::<Vec<_>>() }) }
                else { let mut week = reply("idris", &text); week["remembered"] = json!(["You keep Sundays free."]); week };
            said["ref"] = json!(text.split("\"ref\": \"").nth(1).unwrap()[..8]);
            for (who, text) in [(1, text), (0, format!("<p>{said}</p>"))] { let mark = format!("{:06}", rows.len()); rows.push(json!({ "fingerprint": mark, "senderType": who, "messageText": text })); }
            json!({})
        } else { json!({ "mindId": "m1", "name": "Nova", "isEnabled": true }) };
        Box::pin(async move { Ok(answer) })
    }
}

type Seen = Arc<Mutex<Vec<(String, String)>>>;

/// Stands in for Claude. Each teammate answers the way a good one would, including one mistake
/// for Sam to catch and one for Vera.
fn claude(seen: Seen) -> Client {
    let handler = move |request: http::Request<Wire>, _| {
        let seen = seen.clone();
        async move {
            let body: Value = serde_json::from_slice(&request.into_body().collect().await.map_err(|_| TransportError::connect("body"))?.to_bytes()).unwrap();
            let who = body["system"].as_str().unwrap()[8..].split([',', '.']).next().unwrap().to_lowercase();
            let text = body["messages"][0]["content"].as_array().unwrap().iter().filter_map(|b| b["text"].as_str()).collect::<Vec<_>>().join("\n");
            let pictures = body["messages"][0]["content"].as_array().unwrap().iter().filter(|b| b["type"] == "image").count();
            seen.lock().unwrap().push((who.clone(), format!("{pictures} pictures\n{text}")));
            let answer = reply(&who, &text).to_string();
            let events = [
                ("message_start", json!({ "type": "message_start", "message": { "id": "msg", "type": "message", "role": "assistant", "model": "claude-opus-5-6", "content": [], "stop_reason": null, "stop_sequence": null, "usage": { "input_tokens": 100, "output_tokens": 1 } } })),
                ("content_block_start", json!({ "type": "content_block_start", "index": 0, "content_block": { "type": "text", "text": "" } })),
                ("content_block_delta", json!({ "type": "content_block_delta", "index": 0, "delta": { "type": "text_delta", "text": answer } })),
                ("content_block_stop", json!({ "type": "content_block_stop", "index": 0 })),
                ("message_delta", json!({ "type": "message_delta", "delta": { "stop_reason": "end_turn", "stop_sequence": null }, "usage": { "output_tokens": 50 } })),
                ("message_stop", json!({ "type": "message_stop" })),
            ];
            let stream: String = events.iter().map(|(name, data)| format!("event: {name}\ndata: {data}\n\n")).collect();
            Ok::<_, TransportError>(http::Response::builder().header("content-type", "text/event-stream").body(stream).unwrap())
        }
    };
    Client::builder().api_key("test").http_client(client_fn(handler)).build().unwrap()
}

fn line_of(text: &str, words: &str) -> usize {
    text.lines().find(|line| line.contains(words) && line.contains('[')).and_then(|line| line.split(' ').next()?.parse().ok()).unwrap_or_else(|| panic!("no line says {words}"))
}
fn moment_of(text: &str, title: &str) -> String { text.lines().find(|line| line.contains(&format!("| {title} |"))).unwrap_or_else(|| panic!("no moment {title}")).split(" | ").next().unwrap().to_owned() }

fn reply(who: &str, text: &str) -> Value {
    match who {
        "mara" => {
            let m = |title: &str, kind: &str, from: &str, to: &str, needs: Value| json!({ "title": title, "kind": kind, "from_line": line_of(text, from), "to_line": line_of(text, to), "needs": needs, "shows": "fruit on a table", "focus": 0.5, "why": "Works.", "say": format!("Found {title}.") });
            json!({ "title": "Why your photos look flat", "promise": "Move the light, not the camera.", "moments": [
                m("Flat photo", "claim", "This photo is flat", "the camera isn't", json!([])), m("Table talk", "private", "So, basically", "So, basically", json!([])), m("Lamp moves", "demo", "Watch the orange", "It was flat", json!([])),
                m("Edge light", "demo", "Now put the light", "You get a glowing", json!([2])), m("Bigger light", "demo", "Same lamp", "Watch the edge", json!([2])), m("Passport joke", "joke", "passport photo", "passport photo", json!([])),
                m("Ceiling", "tip", "Turn off", "your dinner", json!([])), m("Window", "tip", "No lamp?", "Same trick", json!([])) ] })
        }
        "idris" if text.contains("Could this stranger tell a friend") => json!({ "same": !text.contains("I have no idea"), "gap": if text.contains("I have no idea") { "What makes a photo flat." } else { "" } }),
        "idris" => {
            let p = |day: &str, platform: &str, job: &str, format: &str, title: &str, moments: &[&str]| json!({ "day": day, "time": "18:30", "platform": platform, "job": job, "format": format, "title": title, "moments": moments.iter().map(|t| moment_of(text, t)).collect::<Vec<_>>(), "idea": "Flat light makes flat photos.", "why": "It earns its slot.", "say": "On it." });
            json!({ "idea": "Move the light.", "say": "One idea this week: move the light.", "left_out": [{ "moment": moment_of(text, "Edge light"), "why": "Lovely shot, second idea." }], "posts": [
                p("Thu", "shorts", "invite", "video", "Passport joke", &["Passport joke"]), p("Tue", "instagram", "deepen", "slides", "One orange", &["Flat photo", "Lamp moves", "Bigger light"]),
                p("Wed", "linkedin", "deepen", "text", "Change one thing", &["Lamp moves"]), p("Fri", "x", "deepen", "text", "Your camera is fine", &["Flat photo", "Window"]) ] })
        }
        "juno" => {
            let take = |words: &str, last: &str| json!({ "from_line": line_of(text, words), "to_line": line_of(text, last), "focus": 0.5 });
            if text.contains("<your_last_cut>") { json!({ "parts": [take("This photo is flat", "the camera isn't"), take("passport photo", "passport photo")], "hook": "Why passport photos look like that", "fixed": "Put your line about flat light in front of the joke.", "why": "The joke needs its setup.", "say": "Went back and got the setup." }) }
            else { json!({ "parts": [take("passport photo", "passport photo")], "hook": "Your passport photo", "fixed": "", "why": "Funniest line in the video.", "say": "First cut of the joke is ready." }) }
        }
        "sam" => {
            let video = text.contains("A vertical video");
            if video && !text.contains("flat.") { json!({ "heard": "Something about passports? I have no idea.", "lost_at": 0.6, "promise": "Nothing I understood.", "kept": false, "next": "Scroll.", "stayed": false }) }
            else { json!({ "heard": "Flat light makes photos look flat.", "lost_at": null, "promise": "It told me why.", "kept": true, "next": "Try it.", "stayed": true }) }
        }
        "vera" => {
            let bad = "You'll get professional results.";
            let claims = if text.contains(bad) { json!([{ "sentence": bad, "line": null, "holds": false, "repair": "" }]) } else { json!([{ "sentence": "Move the lamp.", "line": 1, "holds": true, "repair": "" }]) };
            json!({ "claims": claims, "say": "“Professional results” isn't something you said. It's gone." })
        }
        "nadia" => json!({ "lesson": "They left before the result.", "pattern": "Results first.", "known": "", "agrees": false }),
        "odette" if text.contains("Which of these posts") => json!({ "broken": [{ "post": 0, "line": "Your photos look flat because of the light." }] }),
        "odette" if text.contains("Describe how this person talks") => json!({ "traits": [{ "habit": "You start with the thing in front of you", "detail": "The object comes before you do.", "line": 0 }, { "habit": "You end on something to try", "detail": "Rarely a request to follow.", "line": 3 }] }),
        "odette" if text.contains("like an advert") => json!({ "action": "rewrite", "phrase": "", "keep": 0, "instruction": "Say it plainly, like to a friend.", "test": "Does it sound like an advert?", "rule": "Never sound like an advert." }),
        "odette" => json!({ "action": "ban", "phrase": "Free", "keep": 0, "instruction": "", "test": "", "rule": "Never say “free”." }),
        _ if text.contains("Change this post the way the creator asked") => {
            let many: usize = text.split("Return exactly ").nth(1).unwrap().split(' ').next().unwrap().parse().unwrap();
            json!({ "parts": (0..many).map(|i| if i == 0 { "I moved one lamp. That's the whole trick.".to_owned() } else { format!("Part {} said plainly.", i + 1) }).collect::<Vec<_>>() })
        }
        _ => {
            let reasons = json!([{ "text": "It starts on the change.", "lesson": "invented", "platform": true, "moment": "" }]);
            let (mut slides, mut posts, mut caption) = (json!([]), json!([]), "Why your passport photo looks like that");
            if text.contains("Write four to seven slides") { slides = json!([{ "heading": "Same orange", "body": "Nothing moves except the lamp.", "line": line_of(text, "Watch the orange") }, { "heading": "From the side", "body": "Now it looks round.", "line": line_of(text, "It was flat") }]); caption = "Move the light, not the camera."; }
            if text.contains("three entries in `posts`") { posts = json!(["Why your photos look flat", "One lamp and an orange.", "0:00 The flat photo"]); }
            else if text.contains("in `posts`") { posts = json!(["Your photos look flat because of the light. You'll get professional results. A window works, and it's free. Move the lamp."]); }
            json!({ "caption": caption, "hashtags": ["#light"], "audio": "", "slides": slides, "posts": posts, "reasons": reasons, "say": "Kept it plain." })
        }
    }
}

struct Day { app: axum::Router, studio: Arc<Studio>, seen: Seen, mind: Arc<Colleague>, pool: sqlx::PgPool, ffmpeg: String, _folder: tempfile::TempDir }

async fn open() -> Option<Day> {
    let (Ok(url), Ok(ffmpeg)) = (std::env::var("TEST_DATABASE_URL"), std::env::var("FFMPEG_PATH")) else { eprintln!("skipped: set TEST_DATABASE_URL and FFMPEG_PATH to run the whole day"); return None };
    let pool = sqlx::PgPool::connect(&url).await.unwrap();
    sqlx::raw_sql("drop schema public cascade; create schema public").execute(&pool).await.unwrap();
    let folder = tempfile::tempdir().unwrap();
    let (seen, mind) = (Seen::default(), Arc::new(Colleague::default()));
    let fonts = Path::new(env!("CARGO_MANIFEST_DIR")).join("fonts");
    let set = Settings { mind: "m1".into(), alias: "swyle".into(), wait: Duration::from_secs(5), beat: Duration::from_millis(10) };
    let store = Store::open(&url).await.unwrap();
    store.save_account(&Account { id: "li".into(), platform: Platform::Linkedin, handle: "Rani".into(), goal: String::new(), learn: true, send: false, state: "connected".into(), reads: String::new(), audience: String::new(), patterns: vec![] }).await.unwrap();
    let studio = Arc::new(Studio::new(store, Mind::new(Minds::new(mind.clone(), None), set), Ffmpeg::new(&ffmpeg, 3, 2), slides::Studio::open(&fonts).unwrap(), folder.path().to_owned(), fonts, Some(Brain::new(claude(seen.clone()), "claude-opus-5-6", HashMap::new())), Some(Arc::new(Script(script())))));
    studio.introduce().await.unwrap();
    Some(Day { app: api::router(api::App { studio: studio.clone(), most: 500 << 20, web: vec!["http://localhost:3100".into()] }), studio, seen, mind, pool, ffmpeg, _folder: folder })
}

/// The sample moments joined into one video of about half a minute.
fn film(day: &Day) -> Vec<u8> {
    let out = day.studio.data.join("source.mp4");
    let mut command = Command::new(&day.ffmpeg);
    command.args(["-v", "error", "-y"]);
    for key in ORDER { command.arg("-i").arg(root().join(format!("web/public/media/src-{key}.mp4"))); }
    let inputs: String = (0..ORDER.len()).map(|i| format!("[{i}:v][{i}:a]")).collect();
    assert!(command.args(["-filter_complex", &format!("{inputs}concat=n={}:v=1:a=1[v][a]", ORDER.len()), "-map", "[v]", "-map", "[a]", "-preset", "ultrafast"]).arg(&out).status().unwrap().success());
    std::fs::read(out).unwrap()
}

impl Day {
    async fn ask(&self, method: &str, path: &str, body: Option<Value>) -> (StatusCode, Value) {
        let request = Request::builder().method(method).uri(path).header("content-type", "application/json").body(body.map_or_else(Page::empty, |b| Page::from(b.to_string()))).unwrap();
        let response = self.app.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&bytes).unwrap_or_else(|_| json!(String::from_utf8_lossy(&bytes))))
    }
    async fn send_file(&self, name: &str, bytes: &[u8]) -> (StatusCode, Value) {
        let mut body = format!("--x\r\nContent-Disposition: form-data; name=\"note\"\r\n\r\nMy class opens on Friday\r\n--x\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\n\r\n").into_bytes();
        body.extend(bytes); body.extend(b"\r\n--x--\r\n");
        let response = self.app.clone().oneshot(Request::post("/api/videos").header("content-type", "multipart/form-data; boundary=x").body(Page::from(body)).unwrap()).await.unwrap();
        let status = response.status();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&bytes).unwrap_or_else(|_| json!(String::from_utf8_lossy(&bytes))))
    }
    fn file(&self, link: &str) -> PathBuf { self.studio.data.join("media").join(link.strip_prefix("/api/media/").unwrap()) }
}

#[tokio::test(flavor = "multi_thread")]
async fn one_video_becomes_a_week() {
    let Some(day) = open().await else { return };
    assert_eq!(day.send_file("notes.txt", b"hello").await.0, StatusCode::BAD_REQUEST);
    for (origin, status) in [("https://elsewhere.example", StatusCode::FORBIDDEN), ("http://localhost:3100", StatusCode::NOT_FOUND)] {
        let request = Request::post("/api/videos/none/resume").header("origin", origin).body(Page::empty()).unwrap();
        assert_eq!(day.app.clone().oneshot(request).await.unwrap().status(), status, "{origin}");
    }

    let mut feed = day.studio.feed();
    let mut progress = Vec::new();
    let (status, made) = day.send_file("lamp.mp4", &film(&day)).await;
    assert_eq!(status, StatusCode::OK, "{made}");
    let id = made["id"].as_str().unwrap().to_owned();
    let end = tokio::time::timeout(Duration::from_secs(150), async { loop { match feed.recv().await.unwrap().1 { News::Said(..) => {} News::Listening(now) => progress.push(now), other => break other } } }).await.expect("the day shouldn't take this long");
    assert!(matches!(end, News::Done), "{end:?}");
    assert_eq!(progress.iter().map(|p| (p.share, p.left.is_some())).collect::<Vec<_>>(), [(0.0, false), (0.5, true)], "progress, with a time only once there's something to go on");
    assert!(day.studio.listening(&id).is_none(), "nobody is still listening afterwards");

    let (_, week) = day.ask("GET", "/api/weeks/current", None).await;
    let pieces: Vec<Piece> = serde_json::from_value(week["pieces"].clone()).unwrap();
    assert_eq!(pieces.iter().map(|p| (p.day.as_str(), p.platform)).collect::<Vec<_>>(), [("Tue", Platform::Instagram), ("Wed", Platform::Linkedin), ("Thu", Platform::Shorts), ("Fri", Platform::X), ("Video", Platform::Youtube)]);

    // The joke went back for its setup, eight clips earlier.
    let joke = &pieces[2];
    assert_eq!(joke.reads.iter().map(|r| r.verdict).collect::<Vec<_>>(), [Verdict::Lost, Verdict::Clear]);
    assert_eq!(joke.reads[0].fix.as_ref().unwrap().by, Mate::Juno);
    let Body::Video { src, file, duration, cuts, first_cut, .. } = &joke.body else { panic!("the joke is a video") };
    assert!(cuts.len() == 2 && cuts[0].source.start < 1.0 && cuts[1].source.start > 20.0);
    for (link, wanted) in [(src, *duration), (file, *duration), (&first_cut.as_ref().unwrap().src, first_cut.as_ref().unwrap().duration)] {
        let probe = day.studio.ffmpeg.probe(&day.file(link)).await.unwrap();
        assert_eq!((probe.width, probe.height, probe.sound), (1080, 1920, true));
        assert!((probe.duration - wanted).abs() < 0.2, "{link}: {} instead of {wanted}", probe.duration);
    }

    // Nothing the creator didn't say, and no reason that isn't real.
    let Body::Text { posts } = &pieces[1].body else { panic!() };
    assert_eq!(posts[0], "Your photos look flat because of the light. A window works, and it's free. Move the lamp.");
    assert!(pieces[1].reasons.iter().all(|r| r.status == "style"), "an invented lesson is only taste");

    let Body::Slides { slides } = &pieces[0].body else { panic!() };
    assert!(day.file(slides[1].file.as_ref().unwrap()).metadata().unwrap().len() > 50_000);

    // Sam only ever saw what a viewer sees.
    {
        let seen = day.seen.lock().unwrap();
        for (_, text) in seen.iter().filter(|(who, text)| who == "sam" && !text.contains("scrolling YouTube. ")) { for secret in ["Why your photos look flat\n", "Rani", "My class opens", "<transcript>", "Flat light makes flat photos.", "So, basically"] { assert!(!text.contains(secret), "Sam saw {secret:?} in:\n{text}"); } }
        assert!(seen.iter().any(|(who, text)| who == "sam" && !text.starts_with("0 pictures")));
        assert!(seen.iter().filter(|(who, _)| who == "mara").all(|(_, text)| text.contains("My class opens on Friday")));
    }
    // Whoever finds the private part has to hear it. Nobody who writes, cuts or checks does.
    for (who, text) in day.seen.lock().unwrap().iter().filter(|(who, _)| who != "mara") { assert!(!text.contains("So, basically"), "{who} heard something private in:\n{text}"); }
    // Private talk never got a file, a post or a place in a cut.
    let private = week["moments"].as_array().unwrap().iter().find(|m| m["kind"] == "private").unwrap();
    assert!(private["clip"].is_null() && !day.studio.data.join("media").join(&id).join(format!("{}.mp4", private["id"].as_str().unwrap())).exists());

    // The Mind chose the week, and never heard anything private. Every decision kept its reason.
    day.studio.remembered().await;
    let heard = day.mind.heard();
    assert!(heard.iter().any(|text| text.contains("Plan the week") && text.contains("My class opens on Friday")) && !heard.iter().any(|text| text.contains("So, basically")));
    assert!(heard[0].contains("REMEMBER [swyle:role]"), "it's introduced before it's asked anything");
    assert!(!day.seen.lock().unwrap().iter().any(|(_, text)| text.contains("Plan the week")), "Claude only plans when the Mind can't");
    let said: Vec<TeamEvent> = day.studio.store.said(&id).await.unwrap().into_iter().map(|(_, event)| event).collect();
    assert!(said.iter().any(|event| event.by == Mate::Idris && event.text == "From your Mind: You keep Sundays free."));
    let whys: Vec<(String, String)> = sqlx::query_as("select who, why from decision where video_id = $1").bind(&id).fetch_all(&day.pool).await.unwrap();
    assert!(whys.contains(&("juno".into(), "The joke needs its setup.".into())) && whys.iter().any(|(who, _)| who == "idris") && !whys.iter().any(|(who, _)| who == "sam"));

    // The app can replay the day and knows when it's over.
    let response = day.app.clone().oneshot(Request::get(format!("/api/videos/{id}/events")).body(Page::empty()).unwrap()).await.unwrap();
    let replay = String::from_utf8(tokio::time::timeout(Duration::from_secs(5), response.into_body().collect()).await.unwrap().unwrap().to_bytes().to_vec()).unwrap();
    assert!(replay.contains("I've kept it out") && replay.trim_end().ends_with("event: done\ndata: {}"), "{replay}");

    after(&day, &pieces).await;

    // KEEP_DAY=<folder> leaves the finished files behind, to be watched.
    if let Ok(keep) = std::env::var("KEEP_DAY") {
        std::fs::create_dir_all(&keep).unwrap();
        for entry in std::fs::read_dir(day.studio.data.join("media").join(&id)).unwrap().flatten() { std::fs::copy(entry.path(), Path::new(&keep).join(entry.file_name().to_string_lossy().replace(&id, "day"))).unwrap(); }
    }
}

/// The same day, left open to click through in a browser, with stand-ins for Claude and the Mind.
/// `cargo test --test day -- --ignored`, then open the web app against port 8787.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "serves until stopped"]
async fn a_day_to_click_through() {
    let Some(day) = open().await else { return };
    for (id, platform) in [("tt", Platform::Tiktok), ("ig", Platform::Instagram), ("yt", Platform::Youtube), ("x", Platform::X)] { day.studio.store.save_account(&Account { id: id.into(), platform, handle: String::new(), goal: String::new(), learn: false, send: false, state: "available".into(), reads: String::new(), audience: String::new(), patterns: vec![] }).await.unwrap(); }
    film(&day);
    std::fs::copy(day.studio.data.join("source.mp4"), std::env::temp_dir().join("swyle-lamp.mp4")).unwrap();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:8787").await.unwrap();
    println!("open on 8787");
    axum::serve(listener, day.app.clone()).await.unwrap();
}

/// What the creator does with the week.
async fn after(day: &Day, pieces: &[Piece]) {
    let joke = &pieces[2];
    let Body::Video { file, duration, cuts, .. } = &joke.body else { panic!() };

    // Video can be watched from the middle, and nothing outside the folder can be read.
    let response = day.app.clone().oneshot(Request::get(file.as_str()).header("range", "bytes=100-199").body(Page::empty()).unwrap()).await.unwrap();
    assert_eq!((response.status(), response.headers()["content-length"].to_str().unwrap()), (StatusCode::PARTIAL_CONTENT, "100"));
    for bad in ["/api/media/..%2f/secret.mp4", "/api/media/x/..%2f..%2fsource.mp4", "/api/media/x/.env"] { assert_eq!(day.ask("GET", bad, None).await.0, StatusCode::NOT_FOUND, "{bad}"); }

    // Striking words makes a shorter file to upload.
    let all: Vec<String> = cuts.iter().enumerate().flat_map(|(c, cut)| (0..cut.words.len()).map(move |w| format!("{c}:{w}"))).collect();
    assert_eq!(day.ask("POST", &format!("/api/pieces/{}/review", joke.id), Some(json!({ "strikes": all }))).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(day.ask("POST", &format!("/api/pieces/{}/review", joke.id), Some(json!({ "strikes": ["9:9"] }))).await.0, StatusCode::BAD_REQUEST);
    let second: Vec<String> = (4..cuts[0].words.len()).map(|w| format!("0:{w}")).collect();
    assert_eq!(day.ask("POST", &format!("/api/pieces/{}/review", joke.id), Some(json!({ "strikes": second }))).await.0, StatusCode::OK);
    let recut = async { loop { let now = day.studio.store.piece(&joke.id).await.unwrap().unwrap(); if let Body::Video { file: new, .. } = &now.piece.body && new != file { break new.clone(); } tokio::time::sleep(Duration::from_millis(200)).await; } };
    let new = tokio::time::timeout(Duration::from_secs(60), recut).await.expect("the new file should appear");
    assert!(day.studio.ffmpeg.probe(&day.file(&new)).await.unwrap().duration < duration - 1.0);

    // A correction becomes a rule only after it's been tried on what was approved.
    let friday = &pieces[3];
    assert_eq!(day.ask("POST", &format!("/api/pieces/{}/send", friday.id), None).await.0, StatusCode::BAD_REQUEST, "not approved yet");
    assert_eq!(day.ask("POST", &format!("/api/pieces/{}/review", pieces[1].id), Some(json!({ "approve": true }))).await.0, StatusCode::OK);
    let (_, read) = day.ask("POST", &format!("/api/pieces/{}/correct", friday.id), Some(json!({ "said": "I'd never say free" }))).await;
    assert_eq!(read["change"], json!({ "do": "ban", "phrase": "free" }));
    assert!(read["edits"][0]["after"].as_str().unwrap().ends_with("Move the lamp."));
    let (_, tried) = day.ask("POST", "/api/rules/r1/check", Some(json!({ "change": read["change"], "scope": "everywhere", "but": friday.id }))).await;
    assert_eq!((tried["fits"].as_u64(), tried["clashes"][0]["platform"].as_str()), (Some(0), Some("linkedin")));
    let rule = json!({ "id": "r1", "text": read["rule"], "scope": ["x", "tiktok"], "from": "You said: “I'd never say free”", "learned": "Today", "uses": 0 });
    let (_, kept) = day.ask("POST", "/api/rules/r1/accept", Some(json!({ "rule": rule, "change": read["change"] }))).await;
    assert_eq!((&kept["mind"], &kept["missed"]), (&json!(true), &json!(false)));
    // It reaches the post still waiting on X, and leaves the approved LinkedIn one alone.
    assert_eq!(kept["changed"].as_array().unwrap().iter().map(|c| c["piece"]["id"].as_str().unwrap()).collect::<Vec<_>>(), [friday.id.as_str()]);
    assert!(!kept["changed"][0]["piece"]["posts"][0].as_str().unwrap().contains("free"));
    assert!(day.studio.store.piece(&pieces[1].id).await.unwrap().unwrap().piece.texts()[0].1.contains("free"));

    // A correction no search can make is written again, shown first, and tried on old work by reading it.
    let before = day.studio.store.piece(&friday.id).await.unwrap().unwrap();
    let (_, plain) = day.ask("POST", &format!("/api/pieces/{}/correct", friday.id), Some(json!({ "said": "This sounds like an advert" }))).await;
    assert_eq!((plain["change"]["do"].as_str(), plain["edits"][0]["after"].as_str()), (Some("rewrite"), Some("I moved one lamp. That's the whole trick.")));
    assert_eq!(day.studio.store.piece(&friday.id).await.unwrap().unwrap().piece.texts(), before.piece.texts(), "a preview saves nothing");
    let (_, tried) = day.ask("POST", "/api/rules/r2/check", Some(json!({ "change": plain["change"], "scope": "everywhere" }))).await;
    assert_eq!((tried["fits"].as_u64(), tried["clashes"][0]["pieceId"].as_str()), (Some(0), Some(pieces[1].id.as_str())));

    assert_eq!(day.ask("POST", "/api/rules/read", Some(json!({ "said": "Never write like an advert" }))).await.1["rule"], "Never sound like an advert.");

    // New words on a slide are drawn onto the picture that gets uploaded.
    let Body::Slides { slides } = &pieces[0].body else { panic!() };
    let card = day.file(slides[0].file.as_ref().unwrap());
    let old = std::fs::read(&card).unwrap();
    let mut said: Vec<Value> = slides.iter().map(|s| json!({ "heading": s.heading, "body": s.body })).collect();
    said[0]["heading"] = json!("Only the lamp moved");
    assert_eq!(day.ask("POST", &format!("/api/pieces/{}/review", pieces[0].id), Some(json!({ "piece": { "slides": said } }))).await.0, StatusCode::OK);
    assert!(std::fs::read(&card).unwrap() != old);
    let now = day.studio.store.piece(&pieces[0].id).await.unwrap().unwrap().piece;
    let Body::Slides { slides } = &now.body else { panic!() };
    assert!(slides[0].file.as_ref().unwrap().contains("?v=") && !slides[1].file.as_ref().unwrap().contains("?v="));

    // The kit always hands out a file that matches the words.
    let (_, ready) = day.ask("POST", &format!("/api/pieces/{}/file", joke.id), None).await;
    assert_eq!(ready["file"], json!(new), "already right, so not made again");
    assert_eq!(day.ask("POST", &format!("/api/pieces/{}/review", joke.id), Some(json!({ "strikes": [] }))).await.0, StatusCode::OK);
    let (_, whole) = day.ask("POST", &format!("/api/pieces/{}/file", joke.id), None).await;
    assert!((day.studio.ffmpeg.probe(&day.file(whole["file"].as_str().unwrap())).await.unwrap().duration - duration).abs() < 0.2);

    // Saying a private moment is fine makes its clip. Taking that back removes it.
    let (_, week) = day.ask("GET", "/api/weeks/current", None).await;
    let private = week["moments"].as_array().unwrap().iter().find(|m| m["kind"] == "private").unwrap()["id"].as_str().unwrap().to_owned();
    let clip = day.file(&format!("/api/media/{}/{private}.mp4", week["video"]["id"].as_str().unwrap()));
    for (secret, there) in [(false, true), (true, false)] {
        assert_eq!(day.ask("POST", &format!("/api/moments/{private}/privacy"), Some(json!({ "private": secret }))).await.0, StatusCode::OK);
        assert_eq!(clip.exists(), there);
    }
    assert_eq!(day.ask("GET", "/api/rules", None).await.1[0]["scope"], json!(["x", "tiktok"]));
    // The Mind hears about rules and approvals. When it can't be reached, it hears about them later.
    let news = async || { day.studio.remembered().await; day.mind.heard().into_iter().filter(|text| text.contains("<changes>")).collect::<Vec<_>>().join("\n") };
    assert!(news().await.contains("REMEMBER [rule:r1]: A rule from the creator for X, TikTok: "));
    assert!(news().await.contains(&format!("REMEMBER [piece:{}]: The creator approved a text post for LinkedIn", pieces[1].id)));
    day.mind.away.store(true, Ordering::SeqCst);
    assert_eq!(day.ask("DELETE", "/api/rules/r1", None).await.0, StatusCode::OK, "a rule can go without the Mind");
    assert!(!news().await.contains("FORGET [rule:r1]"));
    assert_eq!(day.studio.store.known().await.unwrap().1, 1);
    day.mind.away.store(false, Ordering::SeqCst);
    let curve: Vec<f64> = (0..20).map(|i| 1.0 - f64::from(i) * 0.04).collect();
    let (status, learned) = day.ask("POST", "/api/results", Some(json!({ "pieceId": joke.id, "accountId": "li", "retention": curve }))).await;
    assert_eq!(status, StatusCode::OK, "{learned}");
    let all = news().await;
    assert!(all.contains("FORGET [rule:r1]") && all.contains("Being tested, not proven yet, on the creator's LinkedIn account Rani only: Results first."), "{all}");
    let (_, now) = day.ask("GET", "/api/mind", None).await;
    assert_eq!((now["name"].as_str(), now["cognition"].as_f64(), now["waiting"].as_i64()), (Some("Nova"), Some(100.0), Some(0)), "{now}");

    // Forgetting an account needs an explicit choice, and reaches the Mind too.
    assert_eq!(day.ask("DELETE", "/api/accounts/li", None).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(day.ask("DELETE", "/api/accounts/li?memory=forget", None).await.0, StatusCode::OK);
    assert!(news().await.contains("FORGET [pattern:li-"));
    assert_eq!(day.ask("GET", "/api/health", None).await.1["mind"], true);

    // What was said in this video turns up when the next one sounds like it, except the private part.
    let found = day.studio.store.earlier("another", "An orange under the light, basically", 5).await.unwrap();
    assert!(found.iter().any(|line| line.contains("orange")) && !found.iter().any(|line| line.contains("So, basically")), "{found:?}");
}
