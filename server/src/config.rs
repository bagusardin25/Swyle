//! Settings, all from the environment. Secrets are read here and never printed.

use std::{collections::HashMap, net::SocketAddr, path::PathBuf, time::Duration};

use anyhow::{Context, Result, ensure};

use crate::{mind::Settings, minds, types::Mate};

pub struct Config {
    pub listen: SocketAddr,
    pub database: String,
    pub data: PathBuf,
    pub fonts: PathBuf,
    pub ffmpeg: PathBuf,
    pub ffmpeg_parallel: usize,
    pub threads: usize,
    pub processor_only: bool,
    pub whisper: Option<PathBuf>,
    pub language: String,
    pub claude_ready: bool,
    pub model: String,
    pub models: HashMap<Mate, String>,
    /// The Builder API key and where to use it.
    pub minds: Option<(String, String)>,
    /// Which Mind runs the week.
    pub mind: Option<Settings>,
    /// Longest upload, in bytes.
    pub most: usize,
    /// Where the web app lives. Changes from any other site are refused.
    pub web: Vec<String>,
}

fn get(key: &str) -> Option<String> { std::env::var(key).ok().map(|v| v.trim().to_owned()).filter(|v| !v.is_empty()) }
fn number(key: &str, fallback: usize) -> Result<usize> { get(key).map_or(Ok(fallback), |v| v.parse().with_context(|| format!("{key} should be a number"))) }

/// `sam=claude-haiku-5-5,kiki=claude-sonnet-5-6`
fn models(list: &str) -> Result<HashMap<Mate, String>> {
    list.split(',').filter(|part| !part.trim().is_empty()).map(|part| { let (who, model) = part.split_once('=').context("CLAUDE_MODELS looks like sam=claude-haiku-5-5")?; Ok((who.trim().parse().map_err(anyhow::Error::msg)?, model.trim().to_owned())) }).collect()
}

impl Config {
    pub fn read() -> Result<Self> {
        let port = number("PORT", 8787)?;
        let minds = get("MINDS_BUILDER_API_KEY").map(|key| (get("MINDS_API_URL").unwrap_or_else(|| minds::URL.into()), key));
        Ok(Self {
            listen: format!("{}:{port}", get("HOST").unwrap_or_else(|| "127.0.0.1".into())).parse().context("HOST should be an IP address")?,
            database: get("DATABASE_URL").context("DATABASE_URL is missing")?,
            data: get("DATA_DIR").map_or_else(|| PathBuf::from("data"), PathBuf::from),
            fonts: get("FONTS_DIR").map_or_else(|| PathBuf::from("fonts"), PathBuf::from),
            ffmpeg: get("FFMPEG_PATH").map_or_else(|| PathBuf::from("ffmpeg"), PathBuf::from),
            ffmpeg_parallel: number("FFMPEG_PARALLEL", 4)?,
            processor_only: get("VIDEO_ENCODER").as_deref() == Some("processor"),
            threads: number("THREADS", 4)?,
            whisper: get("WHISPER_MODEL").map(PathBuf::from),
            language: get("SPEECH_LANGUAGE").unwrap_or_else(|| "auto".into()),
            claude_ready: get("ANTHROPIC_API_KEY").is_some() || get("ANTHROPIC_AUTH_TOKEN").is_some() || get("ANTHROPIC_PROFILE").is_some(),
            model: get("CLAUDE_MODEL").unwrap_or_else(|| "claude-opus-5-6".into()),
            models: models(&get("CLAUDE_MODELS").unwrap_or_default())?,
            mind: match (&minds, get("MINDS_MIND_ID")) {
                (Some(_), Some(mind)) => {
                    let alias = get("MINDS_CONVERSATION").unwrap_or_else(|| "swyle".into());
                    ensure!(minds::safe(&mind), "MINDS_MIND_ID should be the id of a Mind. `swyle-server mind list` shows yours");
                    ensure!(minds::safe(&alias), "MINDS_CONVERSATION can only have letters, numbers, - and _");
                    Some(Settings { mind, alias, wait: Duration::from_secs(number("MINDS_WAIT_SECONDS", 180)? as u64), beat: Duration::from_secs(2) })
                }
                (Some(_), None) => { tracing::warn!("MINDS_BUILDER_API_KEY is set, but not which Mind to use. Run `swyle-server mind list`, then set MINDS_MIND_ID."); None }
                _ => None,
            },
            minds,
            most: number("MAX_UPLOAD_MB", 2048)? * 1024 * 1024,
            web: get("WEB_ORIGIN").unwrap_or_else(|| "http://localhost:3100,http://127.0.0.1:3100".into()).split(',').map(|o| o.trim().trim_end_matches('/').to_owned()).collect(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_teammate_can_use_another_model() {
        assert_eq!(models("sam = claude-haiku-5-5, ").unwrap()[&Mate::Sam], "claude-haiku-5-5");
        assert!(models("bob=x").is_err() && models("sam").is_err());
    }
}
