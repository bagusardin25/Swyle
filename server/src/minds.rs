//! The Hello Minds Builder API, as far as Swyle needs it. The official library is TypeScript only,
//! so this follows the same contract: https://build.hellominds.ai/docs/api

use std::{sync::Arc, time::Duration};

use anyhow::{Context, Result, bail};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use futures::future::BoxFuture;
use reqwest::Method;
use serde_json::{Value, json};

pub const URL: &str = "https://api.build.hellominds.ai";

/// An answer that wasn't a yes. Status 0 means nothing came back at all.
#[derive(Clone, Debug, thiserror::Error)]
#[error("Minds answered {status}: {message}")]
pub struct Refused { pub status: u16, pub message: String }

/// How requests travel. Tests use a stand-in.
pub trait Line: Send + Sync {
    fn call(&self, method: Method, path: String, body: Option<Value>) -> BoxFuture<'_, Result<Value, Refused>>;
}

pub struct Wire { http: reqwest::Client, url: String, key: String }
impl Wire {
    pub fn new(url: &str, key: &str) -> Result<Self> {
        let http = reqwest::Client::builder().connect_timeout(Duration::from_secs(10)).timeout(Duration::from_secs(30)).user_agent("swyle/0.1").build()?;
        Ok(Self { http, url: url.trim_end_matches('/').to_owned(), key: key.to_owned() })
    }
}
impl Line for Wire {
    fn call(&self, method: Method, path: String, body: Option<Value>) -> BoxFuture<'_, Result<Value, Refused>> {
        Box::pin(async move {
            let lost = |error: reqwest::Error| Refused { status: 0, message: if error.is_timeout() { "it took too long".into() } else { error.without_url().to_string() } };
            let mut request = self.http.request(method, format!("{}{path}", self.url)).header("X-Api-Key", &self.key);
            if let Some(body) = &body { request = request.json(body); }
            let response = request.send().await.map_err(lost)?;
            let (status, text) = (response.status(), response.text().await.map_err(lost)?);
            let body = serde_json::from_str(&text).unwrap_or(Value::Null);
            if status.is_success() { Ok(body) } else { Err(Refused { status: status.as_u16(), message: reason(&body) }) }
        })
    }
}
fn reason(body: &Value) -> String {
    let said = body["message"].as_str().or(body["error"]["message"].as_str()).or(body["error"].as_str()).unwrap_or("no reason given");
    said.chars().take(200).collect()
}

/// A Mind on this account.
#[derive(Clone, Debug, PartialEq)]
pub struct Listed { pub id: String, pub name: String, pub awake: bool }

/// One message in a conversation. Fingerprints sort in the order things were said.
#[derive(Clone, Debug, PartialEq)]
pub struct Row { pub mark: String, pub text: String, pub from_mind: bool }

#[derive(Clone)]
pub struct Minds { line: Arc<dyn Line>, human: Option<String> }

impl Minds {
    pub fn new(line: Arc<dyn Line>, human: Option<String>) -> Self { Self { line, human } }
    pub fn dial(url: &str, key: &str) -> Result<Self> { Ok(Self::new(Arc::new(Wire::new(url, key)?), human(key))) }

    /// Reading is safe to repeat, so a hiccup on their side is tried again.
    async fn get(&self, path: String) -> Result<Value, Refused> {
        for wait in [300, 600] {
            match self.line.call(Method::GET, path.clone(), None).await {
                Err(Refused { status: 502..=504, .. }) => tokio::time::sleep(Duration::from_millis(wait)).await,
                other => return other,
            }
        }
        self.line.call(Method::GET, path, None).await
    }

    pub async fn list(&self) -> Result<Vec<Listed>> {
        let human = self.human.as_ref().context("This isn't a Builder API key. Make one at https://build.hellominds.ai/console")?;
        Ok(self.get(format!("/v1/humans/{human}/minds")).await?.as_array().into_iter().flatten().filter_map(listed).collect())
    }
    pub async fn mind(&self, id: &str) -> Result<Listed> { listed(&self.get(format!("/v1/minds/{id}")).await?).context("That Mind came back without an id") }

    /// What the Mind has left to think with. None when the API doesn't say.
    pub async fn cognition(&self, id: &str) -> Result<Option<f64>, Refused> {
        let left = self.get(format!("/v1/minds/{id}/credits")).await?;
        Ok(["swarm", "cognition"].iter().find_map(|key| left[*key].as_f64()))
    }

    /// Ties a name to a Mind. Fine to repeat, but one name never moves to another Mind.
    pub async fn open(&self, alias: &str, mind: &str) -> Result<()> {
        match self.line.call(Method::POST, "/v1/messaging/conversation".into(), Some(json!({ "alias": alias, "mindId": mind }))).await {
            Ok(_) => Ok(()),
            Err(Refused { status: 400 | 409, .. }) => {
                let have = self.get(format!("/v1/messaging/conversations/{alias}")).await?;
                if have["mindId"].as_str().is_some_and(|other| other != mind) { bail!("The conversation “{alias}” belongs to another Mind. Set MINDS_CONVERSATION to a new name."); }
                Ok(())
            }
            Err(error) => Err(error.into()),
        }
    }

    /// Sends a message. Only a conflict is tried again, because then nothing was sent.
    pub async fn say(&self, alias: &str, text: &str) -> Result<(), Refused> {
        let body = json!({ "alias": alias, "messageText": text });
        for wait in [200, 400, 800] {
            match self.line.call(Method::POST, "/v1/messaging/message".into(), Some(body.clone())).await {
                Err(Refused { status: 409, .. }) => tokio::time::sleep(Duration::from_millis(wait)).await,
                other => return other.map(drop),
            }
        }
        self.line.call(Method::POST, "/v1/messaging/message".into(), Some(body)).await.map(drop)
    }

    /// The latest messages, oldest first.
    pub async fn history(&self, alias: &str) -> Result<Vec<Row>, Refused> {
        let page = self.get(format!("/v1/messaging/histories/{alias}?limit=50")).await?;
        let mut rows: Vec<Row> = page.as_array().into_iter().flatten().filter_map(|row| Some(Row {
            mark: row["fingerprint"].as_str()?.to_owned(), text: row["messageText"].as_str().unwrap_or_default().to_owned(),
            from_mind: matches!(row["senderType"].as_i64().or(row["partyType"].as_i64()), Some(0 | 2)),
        })).collect();
        rows.sort_by(|a, b| a.mark.cmp(&b.mark));
        Ok(rows)
    }
}

fn listed(row: &Value) -> Option<Listed> { Some(Listed { id: row["mindId"].as_str()?.to_owned(), name: row["name"].as_str().or(row["mindName"].as_str()).unwrap_or("Unnamed").to_owned(), awake: row["isEnabled"] != false }) }

/// Whose key this is. A Builder key is a token with its owner's id inside.
fn human(key: &str) -> Option<String> {
    let body: Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(key.split('.').nth(1)?.trim_end_matches('=')).ok()?).ok()?;
    body["humanId"].as_str().filter(|id| safe(id)).map(str::to_owned)
}

/// Ids and names go into addresses, so they can only hold plain characters.
pub fn safe(name: &str) -> bool { !name.is_empty() && name.len() <= 80 && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_')) }

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    /// Answers from a list, and remembers what it was asked.
    #[derive(Default)]
    struct Fake { answers: Mutex<Vec<Result<Value, Refused>>>, asked: Mutex<Vec<(Method, String, Option<Value>)>> }
    impl Fake { fn with(answers: Vec<Result<Value, Refused>>) -> (Arc<Self>, Minds) { let fake = Arc::new(Self { answers: Mutex::new(answers), ..Self::default() }); (fake.clone(), Minds::new(fake, Some("h1".into()))) } }
    impl Line for Fake {
        fn call(&self, method: Method, path: String, body: Option<Value>) -> BoxFuture<'_, Result<Value, Refused>> {
            self.asked.lock().unwrap().push((method, path, body));
            let answer = self.answers.lock().unwrap().remove(0);
            Box::pin(async move { answer })
        }
    }
    fn no(status: u16) -> Result<Value, Refused> { Err(Refused { status, message: "no".into() }) }

    #[tokio::test]
    async fn a_conversation_can_be_opened_twice_but_never_moves() {
        let (_, minds) = Fake::with(vec![no(409), Ok(json!({ "mindId": "m1" }))]);
        minds.open("swyle", "m1").await.unwrap();
        let (_, minds) = Fake::with(vec![no(409), Ok(json!({ "mindId": "m2" }))]);
        assert!(minds.open("swyle", "m1").await.unwrap_err().to_string().contains("another Mind"));
    }

    #[tokio::test]
    async fn only_a_conflict_is_sent_again() {
        let (fake, minds) = Fake::with(vec![no(409), Ok(json!({}))]);
        minds.say("swyle", "Hi").await.unwrap();
        assert_eq!(fake.asked.lock().unwrap()[1].2, Some(json!({ "alias": "swyle", "messageText": "Hi" })));
        // It may have arrived, and hearing it twice costs the creator twice.
        let (fake, minds) = Fake::with(vec![no(502)]);
        assert!(minds.say("swyle", "Hi").await.is_err());
        assert_eq!(fake.asked.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn history_reads_oldest_first_and_knows_who_spoke() {
        let (fake, minds) = Fake::with(vec![no(502), Ok(json!([{ "fingerprint": "b", "messageText": "Hello", "senderType": 0 }, { "fingerprint": "a", "messageText": "Hi", "senderType": 1 }, { "messageText": "no mark" }]))]);
        let rows = minds.history("swyle").await.unwrap();
        assert_eq!(rows, [Row { mark: "a".into(), text: "Hi".into(), from_mind: false }, Row { mark: "b".into(), text: "Hello".into(), from_mind: true }]);
        assert_eq!(fake.asked.lock().unwrap()[1].1, "/v1/messaging/histories/swyle?limit=50");
    }

    #[tokio::test]
    async fn a_mind_is_listed_with_what_it_has_left() {
        let (fake, minds) = Fake::with(vec![Ok(json!([{ "mindId": "m1", "name": "Nova", "isEnabled": false }])), Ok(json!({ "swarm": 12.5 }))]);
        assert_eq!(minds.list().await.unwrap(), [Listed { id: "m1".into(), name: "Nova".into(), awake: false }]);
        assert_eq!(minds.cognition("m1").await.unwrap(), Some(12.5));
        assert_eq!(fake.asked.lock().unwrap()[0].1, "/v1/humans/h1/minds");
    }

    #[test]
    fn a_key_says_whose_it_is() {
        let key = |body: &str| format!("x.{}.y", URL_SAFE_NO_PAD.encode(body));
        assert_eq!(human(&key(r#"{"humanId":"abc-1"}"#)).as_deref(), Some("abc-1"));
        assert_eq!(human(&key(r#"{"humanId":"../minds"}"#)), None);
        assert_eq!(human("not a key"), None);
    }
}
