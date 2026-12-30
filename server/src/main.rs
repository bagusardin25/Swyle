use std::{path::Path, sync::Arc};

use anyhow::{Context, Result};
use serde_json::json;
use swyle_server::{api, brain::Brain, config::Config, media::{ffmpeg::Ffmpeg, slides, speech::{Listener, Whisper}}, mind::{Mind, Note, Trouble}, minds::Minds, store::Store, studio::Studio, types::{Account, Platform}};

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::from_filename("../.env").ok();
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt().with_writer(std::io::stderr).with_env_filter(tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info,sqlx=warn,whisper_rs=warn".into())).init();
    if std::env::args().nth(1).as_deref() == Some("mind") { return mind(std::env::args().nth(2).as_deref()).await; }
    let config = Config::read()?;
    if std::env::args().nth(1).as_deref() == Some("listen") { return listen(config, std::env::args().nth(2).context("Which file?")?).await; }

    let store = Store::open(&config.database).await?;
    seed_accounts(&store).await?;
    let mind = match (config.minds, config.mind) { (Some((url, key)), Some(set)) => Mind::new(Minds::dial(&url, &key)?, set), _ => Mind::off() };
    let brain = if config.claude_ready { Some(Brain::new(anthropic::Client::from_env()?, config.model, config.models)) } else { None };
    let ears: Option<Arc<dyn Listener>> = match &config.whisper {
        Some(model) => Some(Arc::new(Whisper::open(model, config.threads, &config.language).with_context(|| format!("The speech model at {} didn't open", model.display()))?)),
        None => None,
    };
    for (ready, what) in [(brain.is_some(), "Claude (ANTHROPIC_API_KEY)"), (mind.is_on(), "the creator's Mind (MINDS_BUILDER_API_KEY and MINDS_MIND_ID)"), (ears.is_some(), "speech (WHISPER_MODEL)")] { if !ready { tracing::warn!("not connected: {what}"); } }
    let fonts = std::path::absolute(&config.fonts)?;
    let slides = slides::Studio::open(Path::new(&fonts))?;
    let studio = Arc::new(Studio::new(store, mind, { let ffmpeg = Ffmpeg::new(config.ffmpeg, config.ffmpeg_parallel, config.threads); if config.processor_only { ffmpeg.on_processor() } else { ffmpeg } }, slides, std::path::absolute(&config.data)?, fonts, brain, ears));

    let listener = tokio::net::TcpListener::bind(config.listen).await.with_context(|| format!("Port {} is taken", config.listen.port()))?;
    tracing::info!("listening on http://{}", config.listen);
    studio.introduce().await?;
    let last = studio.clone();
    axum::serve(listener, api::router(api::App { studio, most: config.most, web: config.web })).with_graceful_shutdown(async { tokio::signal::ctrl_c().await.ok(); }).await?;
    // What's still on its way to the Mind gets a moment to arrive. The rest goes out next time.
    tokio::time::timeout(std::time::Duration::from_secs(20), last.remembered()).await.ok();
    Ok(())
}

/// `listen <file>` writes down one recording and says how long that took.
async fn listen(config: Config, file: String) -> Result<()> {
    let model = config.whisper.context("Set WHISPER_MODEL in .env first")?;
    let sound = Ffmpeg::new(config.ffmpeg, 1, config.threads).sound(Path::new(&file)).await?;
    let clock = std::time::Instant::now();
    let ears = Whisper::open(&model, config.threads, &config.language)?;
    let opened = clock.elapsed().as_secs_f64();
    let length = sound.len() as f64 / 16000.0;
    let words = tokio::task::spawn_blocking(move || ears.listen(&sound, Arc::new(|share| eprintln!("{:.0}%", share * 100.0)))).await??;
    println!("{}", json!({ "length": length, "opened": opened, "took": clock.elapsed().as_secs_f64() - opened, "words": words }));
    Ok(())
}

/// `mind list` shows the Minds on this account. `mind check` asks how the chosen one is doing.
/// `mind week [video]` has it plan a video we already know, and saves nothing. `mind prove` teaches it
/// something, asks for it in another conversation, and has it forget again. The last two use cognition.
async fn mind(what: Option<&str>) -> Result<()> {
    let config = Config::read()?;
    let (url, key) = config.minds.context("Set MINDS_BUILDER_API_KEY in .env first. Make one at https://build.hellominds.ai/console")?;
    let minds = Minds::dial(&url, &key)?;
    if what == Some("list") {
        for one in minds.list().await? { println!("{}  {}{}", one.id, one.name, if one.awake { "" } else { "  (off)" }); }
        return Ok(());
    }
    let set = config.mind.context("Set MINDS_MIND_ID in .env first. `mind list` shows which ones you have")?;
    let id = set.mind.clone();
    let mind = Mind::new(minds.clone(), set);
    let left = async || minds.cognition(&id).await.ok().flatten();
    match what {
        Some("check") => { let now = mind.status().await; println!("{}, {}. Cognition left: {}{}", now.name, if now.awake { "awake" } else { "off" }, now.cognition.map_or_else(|| "unknown".into(), |c| c.to_string()), now.trouble.map_or_else(String::new, |t| format!(". {t}"))); }
        Some("week") => {
            let store = Store::open(&config.database).await?;
            let video = store.video(std::env::args().nth(3).as_deref().unwrap_or("current")).await?.context("There's no such video yet")?;
            let moments: Vec<_> = store.moments(&video.id).await?.into_iter().map(|(moment, _)| moment).collect();
            let (before, clock) = (left().await, std::time::Instant::now());
            let week = mind.week(&video.title, &video.promise, &moments, &store.accounts().await?, &video.note, &[], &store.rules().await?).await.map_err(|trouble| anyhow::anyhow!("{trouble}. {}", trouble.detail()))?;
            println!("{}", serde_json::to_string_pretty(&json!({ "mind": week.plan, "remembered": week.remembered, "now": video.plan, "seconds": clock.elapsed().as_secs(), "cognition": before.zip(left().await).map(|(a, b)| a - b) }))?);
        }
        Some("prove") => prove(&mind).await?,
        _ => println!("Use `mind list`, `mind check`, `mind week` or `mind prove`."),
    }
    Ok(())
}

async fn prove(mind: &Mind) -> Result<()> {
    #[derive(serde::Deserialize)]
    struct Word { word: Option<String> }
    let run = uuid::Uuid::new_v4().simple().to_string()[..6].to_owned();
    let secret = format!("lantern-{run}");
    let note = |forget| Note { key: format!("proof:{run}"), text: format!("The creator's test word is {secret}."), forget, version: 1 };
    let ask = async |place: &str| mind.elsewhere(&format!("swyle-proof-{run}-{place}")).ask("Swyle here. What is this creator's test word? Use null if you don't know one.", r#"{"word": "the word, or null"}"#, |_: &mut Word| Ok(())).await;
    let report = |what: &str, good: Result<bool, Trouble>, clock: std::time::Instant| match good { Ok(good) => println!("{}  {what} ({} s)", if good { "OK  " } else { "FAIL" }, clock.elapsed().as_secs()), Err(trouble) => println!("FAIL  {what}: {trouble}. {}", trouble.detail()) };
    let clock = std::time::Instant::now();
    report("it takes something in and confirms it", mind.tell(&[note(false)]).await.map(|done| done.len() == 1), clock);
    let clock = std::time::Instant::now();
    report("it still knows in another conversation", ask("a").await.map(|said| said.word.is_some_and(|word| word.contains(&secret))), clock);
    let clock = std::time::Instant::now();
    report("it lets go and confirms it", mind.tell(&[note(true)]).await.map(|done| done.len() == 1), clock);
    let clock = std::time::Instant::now();
    report("it no longer knows in a new conversation", ask("b").await.map(|said| said.word.is_none_or(|word| !word.contains(&secret))), clock);
    Ok(())
}

/// One empty seat per platform, so there is something to connect.
async fn seed_accounts(store: &Store) -> Result<()> {
    if !store.accounts().await?.is_empty() { return Ok(()); }
    for (id, platform) in [("tt", Platform::Tiktok), ("ig", Platform::Instagram), ("yt", Platform::Youtube), ("li", Platform::Linkedin), ("x", Platform::X)] {
        store.save_account(&Account { id: id.into(), platform, handle: String::new(), goal: String::new(), learn: false, send: false, state: "available".into(), reads: String::new(), audience: String::new(), patterns: vec![] }).await?;
    }
    Ok(())
}
