//! The HTTP API. Handlers check input, call the studio or the store, and answer.

use std::{convert::Infallible, path::{Path as FilePath, PathBuf}, sync::Arc, time::Duration};

use axum::{Json, Router, body::Body as WebBody, extract::{DefaultBodyLimit, Multipart, Path, Query, Request, State}, http::{HeaderValue, Method, StatusCode, header}, middleware::{self, Next}, response::{IntoResponse, Response, Sse, sse::{Event, KeepAlive}}, routing::{delete, get, patch, post}};
use futures::{StreamExt, stream};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::io::AsyncWriteExt;
use tokio_stream::wrappers::BroadcastStream;
use tower_http::{cors::CorsLayer, services::ServeFile, trace::TraceLayer};
use uuid::Uuid;

use crate::{results, rules::Change, store::StoredPiece, studio::{Listening, News, Studio}, team, types::*};

pub struct App { pub studio: Arc<Studio>, pub most: usize, pub web: Vec<String> }
type Shared = State<Arc<App>>;

/// An error the person using the app can read. Details go to the log, not to the browser.
pub struct Problem(StatusCode, String);
impl Problem {
    fn missing(what: &str) -> Self { Self(StatusCode::NOT_FOUND, format!("We couldn't find that {what}.")) }
    fn bad(why: impl Into<String>) -> Self { Self(StatusCode::BAD_REQUEST, why.into()) }
}
impl IntoResponse for Problem { fn into_response(self) -> Response { (self.0, self.1).into_response() } }
impl From<anyhow::Error> for Problem {
    fn from(error: anyhow::Error) -> Self {
        tracing::error!("{error:#}");
        // Database messages can hold table names or addresses. Everything else here is written for people.
        if error.chain().any(|cause| cause.is::<sqlx::Error>()) { return Self(StatusCode::INTERNAL_SERVER_ERROR, "Something went wrong on our side. Nothing you did is lost.".into()); }
        Self(StatusCode::UNPROCESSABLE_ENTITY, error.to_string())
    }
}
type Answer<T = Json<Value>> = Result<T, Problem>;

pub fn router(app: App) -> Router {
    let most = app.most;
    let app = Arc::new(app);
    // Videos come straight from the browser, because a proxy in between would hold them in memory.
    let web = CorsLayer::new().allow_origin(app.web.iter().filter_map(|o| o.parse().ok()).collect::<Vec<HeaderValue>>()).allow_methods([Method::POST]);
    Router::new()
        .route("/api/health", get(health))
        .route("/api/videos", post(upload).layer::<_, Infallible>(DefaultBodyLimit::max(most.saturating_add(1 << 20))).layer::<_, Infallible>(web))
        .route("/api/videos/{id}", get(video)).route("/api/videos/{id}/events", get(events)).route("/api/videos/{id}/resume", post(resume))
        .route("/api/weeks/{id}", get(week))
        .route("/api/pieces/{id}", get(piece)).route("/api/pieces/{id}/review", post(review)).route("/api/pieces/{id}/correct", post(correct)).route("/api/pieces/{id}/posted", post(posted)).route("/api/pieces/{id}/file", post(file)).route("/api/pieces/{id}/send", post(send))
        .route("/api/moments/{id}/revive", post(revive)).route("/api/moments/{id}/privacy", post(privacy))
        .route("/api/rules", get(rules_list)).route("/api/rules/read", post(rule_read)).route("/api/rules/{id}", delete(rule_retire)).route("/api/rules/{id}/check", post(rule_check)).route("/api/rules/{id}/accept", post(rule_accept))
        .route("/api/portrait", get(portrait)).route("/api/portrait/{id}", patch(cross))
        .route("/api/mind", get(mind)).route("/api/accounts", get(accounts)).route("/api/accounts/{id}", patch(account_change).delete(account_leave)).route("/api/accounts/{id}/connect", post(account_connect)).route("/api/accounts/{id}/playbook", get(account_playbook)).route("/api/accounts/{id}/patterns/{pattern}", delete(pattern_forget))
        .route("/api/results/{week}", get(results_list)).route("/api/results", post(result_add))
        .route("/api/media/{video}/{file}", get(media))
        .layer(middleware::from_fn_with_state(app.clone(), only_our_app))
        .layer(TraceLayer::new_for_http())
        .with_state(app)
}

/// Another website open in the same browser can't start work or change anything here.
async fn only_our_app(State(app): Shared, request: Request, next: Next) -> Response {
    let from = request.headers().get(header::ORIGIN).map(|o| o.to_str().unwrap_or("unreadable").to_owned());
    if matches!(*request.method(), Method::GET | Method::HEAD | Method::OPTIONS) || from.is_none_or(|from| app.web.contains(&from)) { return next.run(request).await; }
    Problem(StatusCode::FORBIDDEN, "That request didn't come from Swyle.".into()).into_response()
}

async fn health(State(app): Shared) -> Json<Value> {
    let s = &app.studio;
    let spent = s.spent();
    Json(json!({ "database": s.store.is_up().await, "claude": s.brain().is_ok(), "mind": s.mind.is_on(), "speech": s.can_hear(), "tokens": { "input": spent.input, "output": spent.output, "cached": spent.cached }, "by": s.spent_by().iter().map(|(model, who, spent)| json!({ "model": model, "who": who, "input": spent.input, "output": spent.output })).collect::<Vec<_>>() }))
}

// Videos

const KINDS: [&str; 6] = ["mp4", "mov", "m4v", "webm", "mkv", "avi"];
fn kind_of(name: &str) -> Option<&'static str> { let end = name.rsplit_once('.')?.1.to_lowercase(); KINDS.into_iter().find(|kind| *kind == end) }

async fn upload(State(app): Shared, mut form: Multipart) -> Answer {
    let id = Uuid::new_v4().simple().to_string()[..12].to_owned();
    let folder = app.studio.data.join("videos");
    tokio::fs::create_dir_all(&folder).await.map_err(anyhow::Error::from)?;
    let (mut saved, mut note): (Option<(PathBuf, String)>, String) = (None, String::new());
    let spoiled = |error: axum::extract::multipart::MultipartError| Problem(error.status(), "The upload stopped. Your video is fine; try once more.".into());
    while let Some(mut field) = form.next_field().await.map_err(spoiled)? {
        match field.name().unwrap_or_default() {
            "note" => note = field.text().await.map_err(spoiled)?.trim().chars().take(500).collect(),
            "url" => {
                let link = field.text().await.map_err(spoiled)?;
                if link.contains("youtu") { return Err(Problem::bad("YouTube doesn't let us take the video from a link. Download it from YouTube Studio and drop the file here.")); }
                return Err(Problem::bad("Links don't work yet. Drop the video file here instead."));
            }
            "file" => {
                let name = field.file_name().unwrap_or("video.mp4").to_owned();
                let kind = kind_of(&name).ok_or_else(|| Problem::bad(format!("{name} isn't a video we can read. Try an MP4 or MOV.")))?;
                let path = folder.join(format!("{id}.{kind}"));
                let mut file = tokio::fs::File::create(&path).await.map_err(anyhow::Error::from)?;
                let mut size = 0_usize;
                let written = async {
                    while let Some(chunk) = field.chunk().await.map_err(spoiled)? {
                        size += chunk.len();
                        if size > app.most { return Err(Problem(StatusCode::PAYLOAD_TOO_LARGE, format!("That's over {} GB. Export a smaller version and try again.", app.most / (1 << 30)))); }
                        file.write_all(&chunk).await.map_err(anyhow::Error::from)?;
                    }
                    file.flush().await.map_err(anyhow::Error::from)?;
                    Ok(())
                }.await;
                if let Err(problem) = written { drop(file); tokio::fs::remove_file(&path).await.ok(); return Err(problem); }
                saved = Some((path, name));
            }
            _ => {}
        }
    }
    let (path, name) = saved.ok_or_else(|| Problem::bad("Add a video file."))?;
    let path = std::path::absolute(&path).map_err(anyhow::Error::from)?;
    app.studio.store.add_video(&id, &name, &path.to_string_lossy(), &note).await?;
    app.studio.start(&id).await?;
    Ok(Json(json!({ "id": id })))
}

async fn video(State(app): Shared, Path(id): Path<String>) -> Answer {
    let video = app.studio.store.video(&id).await?.ok_or_else(|| Problem::missing("video"))?;
    let moments: Vec<_> = app.studio.store.moments(&video.id).await?.into_iter().map(|(m, _)| m).collect();
    Ok(Json(json!({ "id": video.id, "title": video.title, "sourceName": video.source_name, "length": video.duration, "words": video.words.len(), "stage": video.stage, "working": video.working, "problem": video.problem, "idea": video.idea, "promise": video.promise, "moments": moments, "transcript": video.words })))
}

async fn resume(State(app): Shared, Path(id): Path<String>) -> Answer {
    let video = app.studio.store.video(&id).await?.ok_or_else(|| Problem::missing("video"))?;
    Ok(Json(json!({ "started": app.studio.start(&video.id).await? })))
}

#[derive(Deserialize)]
struct Since { #[serde(default)] from: f64 }

/// Everything said so far, then everything said from now on. Subscribing comes first, so nothing
/// falls between the two.
async fn events(State(app): Shared, Path(id): Path<String>, Query(Since { from }): Query<Since>) -> Answer<impl IntoResponse> {
    let live = BroadcastStream::new(app.studio.feed());
    let video = app.studio.store.video(&id).await?.ok_or_else(|| Problem::missing("video"))?;
    let past = app.studio.store.said(&video.id).await?;
    let newest = past.last().map_or(0, |(id, _)| *id);
    let line = |event: &TeamEvent| Event::default().json_data(event).unwrap_or_default();
    let mut open: Vec<Event> = past.iter().filter(|(_, event)| event.at > from).map(|(_, event)| line(event)).collect();
    let over = !video.working;
    if over { open.push(ending(video.problem.as_deref())); }
    let status = |now: Listening| Event::default().event("listening").json_data(now).unwrap_or_default();
    if let Some(now) = app.studio.listening(&video.id) { open.push(status(now)); }
    let id = video.id;
    let rest = live.filter_map(move |news| { let id = id.clone(); async move { match news { Ok((of, news)) if of == id => Some(news), _ => None } } })
        .filter_map(move |news| async move { match news { News::Said(id, event) if id > newest => Some((line(&event), false)), News::Said(..) => None, News::Listening(now) => Some((status(now), false)), News::Done => Some((ending(None), true)), News::Stopped(why) => Some((ending(Some(&why)), true)) } })
        .scan(false, |ended, (event, last)| { let go = !*ended; *ended = last; async move { go.then_some(event) } });
    let rest = if over { stream::empty().left_stream() } else { rest.right_stream() };
    let all = stream::iter(open).chain(rest).map(Ok::<_, Infallible>);
    // `no-transform` stops a proxy from holding events back to compress them together.
    Ok(([(header::CACHE_CONTROL, "no-cache, no-transform")], Sse::new(all).keep_alive(KeepAlive::new().interval(Duration::from_secs(15)))))
}
fn ending(problem: Option<&str>) -> Event { match problem { None => Event::default().event("done").data("{}"), Some(why) => Event::default().event("stopped").json_data(json!({ "problem": why })).unwrap_or_default() } }

// The week

async fn week(State(app): Shared, Path(id): Path<String>) -> Answer {
    let store = &app.studio.store;
    let Some(video) = store.video(&id).await? else { return Ok(Json(json!({ "video": null, "moments": [], "pieces": [], "review": {}, "strikes": {}, "posted": [] }))) };
    let moments: Vec<_> = store.moments(&video.id).await?.into_iter().map(|(m, _)| m).collect();
    let pieces = store.pieces(&video.id).await?;
    let map = |f: &dyn Fn(&StoredPiece) -> Value| Value::Object(pieces.iter().map(|p| (p.piece.id.clone(), f(p))).collect());
    Ok(Json(json!({
        "video": { "id": video.id, "title": video.title, "length": video.duration, "idea": video.idea, "stage": video.stage, "working": video.working, "problem": video.problem },
        "moments": moments, "pieces": pieces.iter().map(|p| &p.piece).collect::<Vec<_>>(),
        "review": map(&|p| json!(p.review)), "strikes": map(&|p| json!(p.strikes)), "posted": pieces.iter().filter(|p| p.posted).map(|p| &p.piece.id).collect::<Vec<_>>(),
    })))
}

async fn find(app: &App, id: &str) -> Answer<StoredPiece> { app.studio.store.piece(id).await?.ok_or_else(|| Problem::missing("post")) }

async fn piece(State(app): Shared, Path(id): Path<String>) -> Answer { let p = find(&app, &id).await?; Ok(Json(json!({ "piece": p.piece, "review": p.review, "strikes": p.strikes, "posted": p.posted }))) }

#[derive(Deserialize)]
struct Reviewed { approve: Option<bool>, piece: Option<Edited>, strikes: Option<Vec<String>> }
/// The parts of a post its owner can change by hand. Everything else in the request is ignored.
#[derive(Deserialize)]
struct Edited { caption: Option<String>, hashtags: Option<Vec<String>>, posts: Option<Vec<String>>, slides: Option<Vec<EditedSlide>> }
#[derive(Deserialize)]
struct EditedSlide { heading: String, body: String }

async fn review(State(app): Shared, Path(id): Path<String>, Json(body): Json<Reviewed>) -> Answer {
    let stored = find(&app, &id).await?;
    let (mut piece, mut strikes) = (stored.piece.clone(), stored.strikes.clone());
    if let Some(edit) = body.piece {
        let (most, tags) = piece.platform.limits();
        if let Some(caption) = edit.caption { if caption.chars().count() > most { return Err(Problem::bad(format!("{} allows {most} characters.", piece.platform.label()))); } piece.caption = caption; }
        if let Some(list) = edit.hashtags { piece.hashtags = list.into_iter().take(tags.max(5)).collect(); }
        if let (Some(posts), Body::Text { posts: mine }) = (edit.posts, &mut piece.body) { if piece.platform == Platform::X && posts.iter().any(|p| p.chars().count() > most) { return Err(Problem::bad("X allows 280 characters.")); } *mine = posts; }
        if let (Some(slides), Body::Slides { slides: mine }) = (edit.slides, &mut piece.body) && slides.len() == mine.len() { for (slide, new) in mine.iter_mut().zip(slides) { (slide.heading, slide.body) = (new.heading.chars().take(120).collect(), new.body.chars().take(500).collect()); } }
    }
    if let Some(wanted) = body.strikes && wanted != stored.strikes {
        let Body::Video { cuts, .. } = &piece.body else { return Err(Problem::bad("Only videos have words to cut.")) };
        let real = |key: &String| key.split_once(':').and_then(|(c, w)| Some((c.parse::<usize>().ok()?, w.parse::<usize>().ok()?))).is_some_and(|(c, w)| cuts.get(c).is_some_and(|cut| w < cut.words.len()));
        if !wanted.iter().all(real) { return Err(Problem::bad("Those words aren't in this video.")); }
        if crate::cuts::without(cuts, &wanted.iter().cloned().collect()).is_empty() { return Err(Problem::bad("Keep at least one word.")); }
        strikes = wanted;
    }
    let same = json!(piece) == json!(stored.piece) && strikes == stored.strikes;
    if !same {
        app.studio.change(&stored, piece, strikes).await?;
        // A yes was for what they saw then.
        app.studio.store.review(&id, Review::Waiting).await?;
    }
    if let Some(yes) = body.approve {
        app.studio.store.review(&id, if yes { Review::Approved } else { Review::Waiting }).await?;
        // What they say yes to is how the Mind learns their taste. It hears about it with the next news.
        let key = format!("piece:{id}");
        if yes { let now = find(&app, &id).await?.piece; app.studio.store.remember(&key, &format!("The creator approved a {} post for {}, on {} at {}, meant to {}: “{}”.", match now.body { Body::Video { .. } => "video", Body::Slides { .. } => "slides", Body::Text { .. } => "text" }, now.platform.label(), now.day, now.time, now.job, now.title)).await?; }
        else { app.studio.store.unremember(&key).await?; }
    }
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct Said { said: String }
async fn correct(State(app): Shared, Path(id): Path<String>, Json(Said { said }): Json<Said>) -> Answer {
    let said = said.trim();
    if said.is_empty() || said.chars().count() > 500 { return Err(Problem::bad("Tell us in a sentence or two.")); }
    let stored = find(&app, &id).await?;
    let (read, change) = app.studio.understand(Some(&stored.piece), said).await?;
    let Some(change) = change else { return Err(Problem::bad("We didn't catch that. Say it another way?")) };
    let done = app.studio.preview(&stored, &change).await?;
    Ok(Json(json!({ "rule": read.rule, "change": change, "edits": done.edits, "piece": done.piece, "strikes": done.strikes })))
}

#[derive(Deserialize)]
struct Posted { posted: bool }
async fn posted(State(app): Shared, Path(id): Path<String>, Json(body): Json<Posted>) -> Answer { find(&app, &id).await?; app.studio.store.posted(&id, body.posted).await?; Ok(Json(json!({ "ok": true }))) }

/// The file to upload, made again first if words were struck out since.
async fn file(State(app): Shared, Path(id): Path<String>) -> Answer {
    find(&app, &id).await?;
    app.studio.recut(&id).await?;
    let Body::Video { file, .. } = find(&app, &id).await?.piece.body else { return Err(Problem::bad("Only videos have a file.")) };
    Ok(Json(json!({ "file": file })))
}

/// Nothing leaves without a yes, and nothing claims to have left when it hasn't.
async fn send(State(app): Shared, Path(id): Path<String>) -> Answer {
    let stored = find(&app, &id).await?;
    if stored.review == Review::Waiting { return Err(Problem::bad("Approve it first.")); }
    Err(Problem(StatusCode::NOT_IMPLEMENTED, format!("Sending to {} isn't connected yet. Save it and post it from the app.", stored.piece.platform.label())))
}

async fn revive(State(app): Shared, Path(id): Path<String>) -> Answer { Ok(Json(json!(app.studio.revive(&id).await?))) }
#[derive(Deserialize)]
struct Privacy { private: bool }
async fn privacy(State(app): Shared, Path(id): Path<String>, Json(body): Json<Privacy>) -> Answer { if app.studio.allow(&id, body.private).await? { Ok(Json(json!({ "ok": true }))) } else { Err(Problem::missing("moment")) } }

// House style

async fn rules_list(State(app): Shared) -> Answer { Ok(Json(json!(app.studio.store.rules().await?))) }
/// A rule written on its own, not about one post.
async fn rule_read(State(app): Shared, Json(Said { said }): Json<Said>) -> Answer {
    let said = said.trim();
    if said.is_empty() || said.chars().count() > 500 { return Err(Problem::bad("Tell us in a sentence or two.")); }
    let (read, change) = app.studio.understand(None, said).await?;
    let Some(change) = change else { return Err(Problem::bad("We didn't catch that. Say it another way?")) };
    Ok(Json(json!({ "rule": read.rule, "change": change })))
}
#[derive(Deserialize)]
struct Tried { change: Change, scope: Scope, but: Option<String> }
async fn rule_check(State(app): Shared, Path(_): Path<String>, Json(body): Json<Tried>) -> Answer { Ok(Json(json!(app.studio.try_rule(&body.change, &body.scope, body.but.as_deref()).await?))) }
#[derive(Deserialize)]
struct Accepted { rule: Rule, change: Option<Change>, but: Option<String> }
async fn rule_accept(State(app): Shared, Path(id): Path<String>, Json(body): Json<Accepted>) -> Answer {
    let mut rule = body.rule;
    if rule.text.trim().is_empty() || rule.text.chars().count() > 200 || id.len() > 80 { return Err(Problem::bad("A rule is one short sentence.")); }
    rule.id = id; rule.change = body.change.or(rule.change);
    app.studio.accept(&rule).await?;
    // The rule is kept either way. If this week can't follow it yet, say so instead of failing.
    let (changed, missed) = match app.studio.follow(&rule, body.but.as_deref()).await { Ok(changed) => (changed, false), Err(error) => { tracing::error!(rule = rule.id, "week not changed: {error:#}"); (Vec::new(), true) } };
    Ok(Json(json!({ "ok": true, "mind": app.studio.mind.is_on(), "missed": missed, "changed": changed.iter().map(|p| json!({ "piece": p.piece, "strikes": p.strikes })).collect::<Vec<_>>() })))
}
async fn rule_retire(State(app): Shared, Path(id): Path<String>) -> Answer { if app.studio.store.retire(&id).await? { app.studio.unlearn([format!("rule:{id}")]).await?; Ok(Json(json!({ "ok": true }))) } else { Err(Problem::missing("rule")) } }
async fn portrait(State(app): Shared) -> Answer { Ok(Json(json!(app.studio.portrait("current").await?))) }
#[derive(Deserialize)]
struct Crossed { crossed: bool }
async fn cross(State(app): Shared, Path(id): Path<String>, Json(body): Json<Crossed>) -> Answer { app.studio.store.cross_trait(&id, body.crossed).await?; Ok(Json(json!({ "ok": true }))) }

// The creator's Mind

async fn mind(State(app): Shared) -> Answer {
    let (status, (known, waiting)) = (app.studio.mind.status().await, app.studio.store.known().await?);
    Ok(Json(json!({ "on": status.on, "name": status.name, "awake": status.awake, "cognition": status.cognition, "trouble": status.trouble, "known": known, "waiting": waiting })))
}

// Accounts

async fn account(app: &App, id: &str) -> Answer<Account> { app.studio.store.accounts().await?.into_iter().find(|a| a.id == id).ok_or_else(|| Problem::missing("account")) }
async fn accounts(State(app): Shared) -> Answer { Ok(Json(json!(app.studio.store.accounts().await?))) }
#[derive(Deserialize)]
struct AccountChange { goal: Option<String>, learn: Option<bool>, send: Option<bool>, handle: Option<String> }
async fn account_change(State(app): Shared, Path(id): Path<String>, Json(body): Json<AccountChange>) -> Answer {
    let mut a = account(&app, &id).await?;
    if let Some(goal) = body.goal { a.goal = goal.chars().take(160).collect(); }
    if let Some(handle) = body.handle { a.handle = handle.chars().take(60).collect(); }
    a.learn = body.learn.unwrap_or(a.learn); a.send = body.send.unwrap_or(a.send);
    app.studio.store.save_account(&a).await?;
    Ok(Json(json!(a)))
}
async fn account_connect(State(app): Shared, Path(id): Path<String>) -> Answer {
    let a = account(&app, &id).await?;
    Err(Problem(StatusCode::NOT_IMPLEMENTED, format!("Signing in to {} isn't set up yet.", a.platform.label())))
}
#[derive(Deserialize)]
struct Leaving { #[serde(default)] memory: String }
async fn account_leave(State(app): Shared, Path(id): Path<String>, Query(q): Query<Leaving>) -> Answer {
    let mut a = account(&app, &id).await?;
    match q.memory.as_str() {
        "forget" => { app.studio.store.forget_account(&id).await?; let lessons: Vec<_> = a.patterns.iter().map(|p| format!("pattern:{}", p.id)).collect(); app.studio.unlearn(lessons).await?; }
        "keep" => { a.state = "available".into(); a.learn = false; a.send = false; app.studio.store.save_account(&a).await?; }
        _ => return Err(Problem::bad("Say whether to keep or forget what we learned.")),
    }
    Ok(Json(json!({ "ok": true, "mind": app.studio.mind.is_on() })))
}
async fn account_playbook(State(app): Shared, Path(id): Path<String>) -> Answer { let a = account(&app, &id).await?; Ok(Json(json!({ "audience": a.audience, "patterns": a.patterns }))) }
async fn pattern_forget(State(app): Shared, Path((id, pattern)): Path<(String, String)>) -> Answer {
    if app.studio.store.drop_pattern(&id, &pattern).await? { app.studio.unlearn([format!("pattern:{pattern}")]).await?; }
    Ok(Json(json!({ "ok": true })))
}

// Results

async fn results_list(State(app): Shared, Path(_): Path<String>) -> Answer { Ok(Json(json!(app.studio.store.results().await?))) }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Measured { piece_id: String, account_id: String, retention: Vec<f64>, source: Option<String> }

/// Takes a curve for one post, finds what people left on, and lets Nadia learn from it.
async fn result_add(State(app): Shared, Json(body): Json<Measured>) -> Answer {
    if body.retention.len() < 5 || body.retention.len() > 20_000 || body.retention.iter().any(|v| !v.is_finite() || !(0.0..=5.0).contains(v)) { return Err(Problem::bad("That doesn't look like a retention curve.")); }
    let (stored, a) = (find(&app, &body.piece_id).await?, account(&app, &body.account_id).await?);
    let words = match &stored.piece.body { Body::Video { cuts, .. } => crate::cuts::without(cuts, &stored.strikes.iter().cloned().collect()).into_iter().flat_map(|cut| cut.words).collect(), _ => Vec::new() };
    let mut outcome = Outcome { piece_id: body.piece_id, account_id: a.id.clone(), title: stored.piece.title.clone(), source: body.source.unwrap_or_else(|| "api".into()), drop: results::drop_point(&body.retention, &words), sam_guess: stored.piece.reads.last().and_then(|r| r.lost_at).unwrap_or(0.0), retention: body.retention, words };
    if a.learn && let Ok(brain) = app.studio.brain() {
        let learned = team::lesson(brain, &outcome.title, &a, &results::spelled(&outcome.retention, &outcome.words)).await?.value;
        outcome.drop.lesson = learned.lesson;
        if a.patterns.iter().any(|p| p.id == learned.known) { app.studio.store.weigh_pattern(&learned.known, learned.agrees).await?; app.studio.learn_pattern(&a.id, &learned.known).await?; }
        else if !learned.pattern.trim().is_empty() {
            let pattern = Pattern { id: format!("{}-{}", a.id, &Uuid::new_v4().simple().to_string()[..6]), text: learned.pattern, status: PatternStatus::Testing, evidence: format!("1 post, {}", outcome.title) };
            app.studio.store.save_pattern(&a.id, &pattern).await?;
            app.studio.learn_pattern(&a.id, &pattern.id).await?;
        }
    }
    app.studio.store.save_result(&outcome).await?;
    Ok(Json(json!(outcome)))
}

// Files

/// Finished media, with ranges so a phone can seek. Only names we make ourselves are served.
async fn media(State(app): Shared, Path((video, file)): Path<(String, String)>, request: Request) -> Answer<Response> {
    let plain = |text: &str| !text.is_empty() && text.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')) && !text.contains("..");
    let kind = FilePath::new(&file).extension().and_then(|e| e.to_str()).unwrap_or_default();
    if !plain(&video) || !plain(&file) || !["mp4", "jpg", "png"].contains(&kind) { return Err(Problem::missing("file")); }
    let mut response = ServeFile::new(app.studio.data.join("media").join(video).join(file)).try_call(request).await.map_err(anyhow::Error::from)?.map(WebBody::new);
    if response.status() == StatusCode::NOT_FOUND { return Err(Problem::missing("file")); }
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("private, max-age=3600"));
    Ok(response)
}
