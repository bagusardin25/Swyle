//! One way to ask Claude: typed answers, a second try when an answer misses its shape, and a
//! count of every token spent.

use std::{collections::{BTreeMap, HashMap}, sync::{Arc, Mutex}};

use anthropic::{
    Client,
    types::{
        beta::messages::{BetaContentBlockParam, BetaEffortLevel, BetaFallbacksParam, BetaImageBlockParam, BetaJsonOutputFormat, BetaMessage, BetaMessageParam, BetaOutputConfig, BetaBase64ImageSourceMediaType, MessageCreateParams},
    },
};
use anyhow::{Context, Result, bail};
use schemars::JsonSchema;
use serde::de::DeserializeOwned;

use crate::types::Mate;

pub enum Part { Text(String), Picture(Vec<u8>) }
impl From<String> for Part { fn from(text: String) -> Self { Part::Text(text) } }
impl From<&str> for Part { fn from(text: &str) -> Self { Part::Text(text.to_owned()) } }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Effort { Low, Medium, High }

pub struct Ask { pub who: Mate, pub parts: Vec<Part>, pub effort: Effort, pub room: i64 }

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Spent { pub input: i64, pub output: i64, pub cached: i64 }

pub struct Answer<T> { pub value: T, pub spent: Spent, pub model: String }

#[derive(Clone)]
pub struct Brain { client: Client, model: String, models: Arc<HashMap<Mate, String>>, total: Arc<Mutex<BTreeMap<(String, Mate), Spent>>> }

impl Brain {
    /// `models` lets one teammate run on a different model, for example `sam=claude-haiku-5-5`.
    pub fn new(client: Client, model: impl Into<String>, models: HashMap<Mate, String>) -> Self {
        Self { client, model: model.into(), models: Arc::new(models), total: Arc::default() }
    }

    pub fn total(&self) -> Spent { self.each().into_iter().fold(Spent::default(), |sum, (_, _, one)| Spent { input: sum.input + one.input, output: sum.output + one.output, cached: sum.cached + one.cached }) }
    /// Tokens by model and teammate, because one price doesn't fit all of them.
    pub fn each(&self) -> Vec<(String, Mate, Spent)> { self.total.lock().expect("nothing panics while counting").iter().map(|((model, who), spent)| (model.clone(), *who, *spent)).collect() }

    pub async fn ask<T: DeserializeOwned + JsonSchema>(&self, ask: Ask) -> Result<Answer<T>> {
        let model = self.models.get(&ask.who).unwrap_or(&self.model).clone();
        let effort = match ask.effort { Effort::Low => BetaEffortLevel::Low, Effort::Medium => BetaEffortLevel::Medium, Effort::High => BetaEffortLevel::High };
        let content: Vec<BetaContentBlockParam> = ask.parts.into_iter().map(|part| match part {
            Part::Text(text) => BetaContentBlockParam::text(text),
            Part::Picture(jpeg) => BetaImageBlockParam::from_bytes(jpeg, BetaBase64ImageSourceMediaType::Jpeg).into(),
        }).collect();
        let params = MessageCreateParams::new(model.clone(), [BetaMessageParam::user(content)], ask.room)
            .system(character(ask.who))
            .output_config(BetaOutputConfig::new().effort(effort).format(BetaJsonOutputFormat::for_type::<T>()))
            // If a safety filter declines by mistake, another model answers instead of the week failing.
            .add_beta("server-side-fallback-2026-07-01")
            .fallbacks(BetaFallbacksParam::Default);

        let mut last = String::new();
        for _ in 0..2 {
            let stream = self.client.beta().messages().create_stream(&params).accumulate().await.with_context(|| format!("{} couldn't reach Claude", ask.who))?;
            let message = stream.final_message().await.with_context(|| format!("{}'s answer was cut off", ask.who))?;
            let spent = self.count(ask.who, &message);
            match message.parse_output::<T>() {
                Ok(value) => return Ok(Answer { value, spent, model: message.model.to_string() }),
                Err(error) => {
                    last = error.to_string();
                    let stop = message.stop_reason.as_ref().map(|reason| reason.as_ref().to_owned()).unwrap_or_default();
                    tracing::warn!(who = %ask.who, stop, "answer not usable: {last}");
                    if stop == "refusal" { bail!("Claude declined this one ({})", ask.who); }
                }
            }
        }
        bail!("{} gave an answer we couldn't read twice in a row: {last}", ask.who)
    }

    fn count(&self, who: Mate, message: &BetaMessage) -> Spent {
        let spent = Spent { input: message.usage.input_tokens, output: message.usage.output_tokens, cached: message.usage.cache_read_input_tokens.unwrap_or(0) };
        let mut all = self.total.lock().expect("nothing panics while counting");
        let total = all.entry((message.model.to_string(), who)).or_default();
        total.input += spent.input; total.output += spent.output; total.cached += spent.cached;
        spent
    }
}

/// Who they are. Sam gets no team brief: he must not know there is a team.
pub fn character(who: Mate) -> String {
    const TEAM: &str = include_str!("../agents/_team.md");
    let own = match who {
        Mate::Mara => include_str!("../agents/mara.md"),
        Mate::Idris => include_str!("../agents/idris.md"),
        Mate::Juno => include_str!("../agents/juno.md"),
        Mate::Sam => return include_str!("../agents/sam.md").to_owned(),
        Mate::Vera => include_str!("../agents/vera.md"),
        Mate::Odette => include_str!("../agents/odette.md"),
        Mate::Nadia => include_str!("../agents/nadia.md"),
        Mate::Kiki => include_str!("../agents/kiki.md"),
        Mate::Lune => include_str!("../agents/lune.md"),
        Mate::Theo => include_str!("../agents/theo.md"),
        Mate::Priya => include_str!("../agents/priya.md"),
        Mate::Dex => include_str!("../agents/dex.md"),
    };
    format!("{own}\n---\n\n{TEAM}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use anthropic::transport::mock::MockHttpClient;
    use serde::Deserialize;

    #[derive(Debug, Deserialize, JsonSchema)]
    struct Said { say: String }

    fn ask(who: Mate) -> Ask { Ask { who, parts: vec!["What is this?".into(), Part::Picture(vec![1, 2, 3])], effort: Effort::Low, room: 1000 } }

    #[tokio::test]
    async fn answers_come_back_typed_and_counted() {
        let api = MockHttpClient::new();
        api.push_message_stream(BetaMessage::mock(r#"{"say":"An orange."}"#));
        let brain = Brain::new(api.client(), "claude-opus-5-6", HashMap::new());
        assert_eq!(brain.ask::<Said>(ask(Mate::Mara)).await.unwrap().value.say, "An orange.");
        let body = api.last_request().json();
        assert_eq!(body["model"], "claude-opus-5-6");
        assert_eq!(body["output_config"]["effort"], "low");
        assert_eq!(body["fallbacks"], "default");
        assert_eq!(body["messages"][0]["content"][1]["type"], "image");
        assert!(body.get("temperature").is_none() && body.get("thinking").is_none(), "Opus 5.6 rejects both");
    }

    #[tokio::test]
    async fn a_broken_answer_is_asked_for_once_more() {
        let api = MockHttpClient::new();
        api.push_message_stream(BetaMessage::mock("not json"));
        api.push_message_stream(BetaMessage::mock(r#"{"say":"Better."}"#));
        let brain = Brain::new(api.client(), "claude-opus-5-6", HashMap::from([(Mate::Sam, "claude-haiku-5-5".to_owned())]));
        assert_eq!(brain.ask::<Said>(ask(Mate::Sam)).await.unwrap().value.say, "Better.");
        assert_eq!(api.requests().len(), 2);
        assert_eq!(api.last_request().json()["model"], "claude-haiku-5-5");
    }

    #[test]
    fn sam_does_not_know_there_is_a_team() {
        let sam = character(Mate::Sam).to_lowercase();
        for word in ["swyle", "creator's voice", "mara", "juno", "solo creator"] { assert!(!sam.contains(word), "Sam shouldn't know about {word}"); }
        assert!(character(Mate::Juno).contains("solo creator"));
    }
}
