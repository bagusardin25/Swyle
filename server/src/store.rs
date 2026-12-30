//! Reading and writing the database. Nothing here decides anything.

use anyhow::{Context, Result};
use serde_json::Value;
use sqlx::{PgPool, Row, postgres::{PgPoolOptions, PgRow}, types::Json};

use crate::{brain::Spent, mind::Note, rules::Change, types::*};

#[derive(Clone)]
pub struct Store { pool: PgPool }

#[derive(Clone, Debug)]
pub struct Video { pub id: String, pub title: String, pub source_name: String, pub path: String, pub note: String, pub duration: f64, pub sound: bool, pub stage: String, pub working: bool, pub problem: Option<String>, pub idea: String, pub promise: String, pub words: Vec<Word>, pub scenes: Vec<f64>, pub plan: Option<Value> }

#[derive(Clone, Debug)]
pub struct StoredPiece { pub piece: Piece, pub review: Review, pub strikes: Vec<String>, pub posted: bool, pub video_id: Option<String> }

/// Something a teammate decided, with the reason.
#[derive(Clone, Debug)]
pub struct Decision { pub who: Mate, pub key: String, pub asked: String, pub answered: String, pub why: String, pub steps: Vec<String>, pub spent: Spent, pub model: String }

#[derive(Clone, Debug, serde::Serialize)]
pub struct Trait { pub id: String, pub r#trait: String, pub detail: String, pub quote: String, pub from: String, pub crossed: bool }

fn parse<T: std::str::FromStr<Err = String>>(text: &str) -> Result<T> { text.parse().map_err(anyhow::Error::msg) }

fn piece(row: &PgRow) -> Result<StoredPiece> {
    Ok(StoredPiece { piece: row.try_get::<Json<Piece>, _>("body")?.0, review: parse(row.try_get("review")?)?, strikes: row.try_get("strikes")?, posted: row.try_get("posted")?, video_id: row.try_get("video_id")? })
}
fn scope(list: Option<Vec<String>>) -> Result<Scope> {
    Ok(match list { None => Scope::ALL, Some(list) => Scope::Only(list.iter().map(|p| parse(p)).collect::<Result<_>>()?) })
}
fn scope_column(scope: &Scope) -> Option<Vec<String>> { match scope { Scope::Everywhere(_) => None, Scope::Only(list) => Some(list.iter().map(|p| p.as_str().to_owned()).collect()) } }

impl Store {
    pub async fn open(url: &str) -> Result<Self> {
        let pool = PgPoolOptions::new().max_connections(8).acquire_timeout(std::time::Duration::from_secs(20)).connect(url).await.context("The database didn't answer")?;
        sqlx::migrate!().run(&pool).await?;
        // Nobody can still be working if the server has just started.
        sqlx::query("update video set working = false, problem = 'The server restarted while they were working.' where working").execute(&pool).await?;
        Ok(Self { pool })
    }
    pub async fn is_up(&self) -> bool { sqlx::query("select 1").execute(&self.pool).await.is_ok() }

    // Videos

    pub async fn add_video(&self, id: &str, name: &str, path: &str, note: &str) -> Result<()> {
        sqlx::query("insert into video (id, source_name, path, note) values ($1, $2, $3, $4)").bind(id).bind(name).bind(path).bind(note).execute(&self.pool).await?;
        Ok(())
    }
    pub async fn video(&self, id: &str) -> Result<Option<Video>> {
        let row = if id == "current" { sqlx::query("select * from video order by created_at desc limit 1").fetch_optional(&self.pool).await? } else { sqlx::query("select * from video where id = $1").bind(id).fetch_optional(&self.pool).await? };
        row.map(|row| Ok(Video { id: row.try_get("id")?, title: row.try_get("title")?, source_name: row.try_get("source_name")?, path: row.try_get("path")?, note: row.try_get("note")?, duration: row.try_get("duration")?, sound: row.try_get("sound")?, stage: row.try_get("stage")?, working: row.try_get("working")?, problem: row.try_get("problem")?, idea: row.try_get("idea")?, promise: row.try_get("promise")?, words: row.try_get::<Json<_>, _>("words")?.0, scenes: row.try_get::<Json<_>, _>("scenes")?.0, plan: row.try_get("plan")? })).transpose()
    }
    /// Only one run per video. Returns false if someone is already on it.
    pub async fn claim_video(&self, id: &str) -> Result<bool> {
        Ok(sqlx::query("update video set working = true, problem = null where id = $1 and not working").bind(id).execute(&self.pool).await?.rows_affected() == 1)
    }
    pub async fn release_video(&self, id: &str, problem: Option<&str>) -> Result<()> {
        sqlx::query("update video set working = false, problem = $2 where id = $1").bind(id).bind(problem).execute(&self.pool).await?;
        Ok(())
    }
    pub async fn heard(&self, id: &str, duration: f64, sound: bool, words: &[Word], scenes: &[f64]) -> Result<()> {
        sqlx::query("update video set duration = $2, sound = $3, words = $4, scenes = $5, stage = 'heard' where id = $1").bind(id).bind(duration).bind(sound).bind(Json(words)).bind(Json(scenes)).execute(&self.pool).await?;
        Ok(())
    }
    pub async fn mapped(&self, id: &str, title: &str, promise: &str, moments: &[(Moment, f64)]) -> Result<()> {
        let mut tx = self.pool.begin().await?;
        sqlx::query("delete from moment where video_id = $1").bind(id).execute(&mut *tx).await?;
        for (position, (moment, focus)) in moments.iter().enumerate() {
            sqlx::query("insert into moment (video_id, id, position, title, kind, starts, ends, first_line, last_line, said, shows, needs, focus, why) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)")
                .bind(id).bind(&moment.id).bind(position as i32).bind(&moment.title).bind(moment.kind.as_str()).bind(moment.at).bind(moment.at + moment.duration).bind(moment.lines.0 as i32).bind(moment.lines.1 as i32).bind(&moment.said).bind(&moment.shows).bind(&moment.needs).bind(focus).bind(&moment.why).execute(&mut *tx).await?;
        }
        sqlx::query("update video set title = $2, promise = $3, stage = 'mapped' where id = $1").bind(id).bind(title).bind(promise).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok(())
    }
    pub async fn moments(&self, id: &str) -> Result<Vec<(Moment, f64)>> {
        sqlx::query("select * from moment where video_id = $1 order by position").bind(id).fetch_all(&self.pool).await?.iter().map(|row| {
            let (starts, ends): (f64, f64) = (row.try_get("starts")?, row.try_get("ends")?);
            let kind: MomentKind = parse(row.try_get("kind")?)?;
            let moment_id: String = row.try_get("id")?;
            let media = |suffix: &str| (kind != MomentKind::Private).then(|| format!("/api/media/{id}/{moment_id}{suffix}"));
            Ok((Moment { title: row.try_get("title")?, kind, at: starts, duration: ends - starts, said: row.try_get("said")?, needs: row.try_get("needs")?, shows: row.try_get("shows")?, used: row.try_get("used")?, why: row.try_get("why")?, lines: (row.try_get::<i32, _>("first_line")? as usize, row.try_get::<i32, _>("last_line")? as usize), clip: media(".mp4"), still: media(".jpg"), id: moment_id }, row.try_get("focus")?))
        }).collect()
    }
    pub async fn planned(&self, id: &str, idea: &str, plan: &Value, used: &[String], left: &[(String, String)]) -> Result<()> {
        let mut tx = self.pool.begin().await?;
        sqlx::query("update moment set used = id = any($2) where video_id = $1").bind(id).bind(used).execute(&mut *tx).await?;
        for (moment, why) in left { sqlx::query("update moment set why = $3 where video_id = $1 and id = $2 and kind <> 'private'").bind(id).bind(moment).bind(why).execute(&mut *tx).await?; }
        sqlx::query("update video set idea = $2, plan = $3, stage = 'planned' where id = $1").bind(id).bind(idea).bind(plan).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok(())
    }
    pub async fn unused(&self, video: &str, moments: &[String]) -> Result<()> {
        sqlx::query("update moment set used = false, why = 'The post it was in didn''t make sense on its own.' where video_id = $1 and id = any($2)").bind(video).bind(moments).execute(&self.pool).await?;
        Ok(())
    }
    pub async fn use_moment(&self, video: &str, moment: &str) -> Result<()> {
        sqlx::query("update moment set used = true where video_id = $1 and id = $2").bind(video).bind(moment).execute(&self.pool).await?;
        Ok(())
    }
    /// The creator decides whether a private moment may be used.
    pub async fn set_private(&self, id: &str, private: bool) -> Result<bool> {
        Ok(sqlx::query("update moment set kind = case when $2 then 'private' else 'story' end, why = case when $2 then why else 'You said it''s fine to use. Nobody needed it this week.' end where id = $1").bind(id).bind(private).execute(&self.pool).await?.rows_affected() == 1)
    }
    pub async fn ready(&self, id: &str) -> Result<()> { sqlx::query("update video set stage = 'ready' where id = $1").bind(id).execute(&self.pool).await?; Ok(()) }

    // What the team says while it works

    pub async fn say(&self, video: &str, event: &TeamEvent) -> Result<i64> {
        Ok(sqlx::query_scalar("insert into team_event (video_id, at, event) values ($1, $2, $3) returning id").bind(video).bind(event.at).bind(Json(event)).fetch_one(&self.pool).await?)
    }
    pub async fn said(&self, video: &str) -> Result<Vec<(i64, TeamEvent)>> {
        sqlx::query("select id, event from team_event where video_id = $1 order by id").bind(video).fetch_all(&self.pool).await?.iter().map(|row| Ok((row.try_get("id")?, row.try_get::<Json<TeamEvent>, _>("event")?.0))).collect()
    }

    /// Writes down a decision. A repeat replaces the one before it.
    pub async fn decided(&self, video: &str, d: &Decision) -> Result<()> {
        sqlx::query("insert into decision (video_id, who, key, asked, answered, why, steps, model, input, output) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (video_id, who, key) do update set asked = excluded.asked, answered = excluded.answered, why = excluded.why, steps = excluded.steps, model = excluded.model, input = excluded.input, output = excluded.output, at = now()")
            .bind(video).bind(d.who.as_str()).bind(&d.key).bind(&d.asked).bind(&d.answered).bind(&d.why).bind(&d.steps).bind(&d.model).bind(d.spent.input).bind(d.spent.output).execute(&self.pool).await?;
        Ok(())
    }
    /// What the creator said in other videos that sounds like this. Private talk stays out of it.
    pub async fn earlier(&self, but: &str, text: &str, most: i64) -> Result<Vec<String>> {
        let mut words: Vec<String> = text.split(|c: char| !c.is_alphanumeric()).filter(|word| word.chars().count() >= 5).map(str::to_lowercase).collect();
        words.sort(); words.dedup(); words.truncate(60);
        if words.is_empty() { return Ok(Vec::new()); }
        let rows = sqlx::query("select v.title, to_char(v.created_at, 'FMDD Mon YYYY') as day, m.said from moment m join video v on v.id = m.video_id, to_tsquery('simple', $2) q where m.video_id <> $1 and m.kind <> 'private' and to_tsvector('simple', m.title || ' ' || m.said) @@ q order by ts_rank(to_tsvector('simple', m.title || ' ' || m.said), q) desc limit $3").bind(but).bind(words.join(" | ")).bind(most).fetch_all(&self.pool).await?;
        rows.iter().map(|row| Ok(format!("In “{}”, {}: {}", row.try_get::<String, _>("title")?, row.try_get::<String, _>("day")?, row.try_get::<String, _>("said")?))).collect()
    }

    // What the creator's Mind should know

    /// Puts something on the list for the Mind. Saying the same thing twice changes nothing.
    pub async fn remember(&self, key: &str, text: &str) -> Result<()> {
        sqlx::query("insert into mind_note (key, text) values ($1, $2) on conflict (key) do update set text = excluded.text, forget = false, version = mind_note.version + 1, told_at = null, at = now() where mind_note.text <> excluded.text or mind_note.forget").bind(key).bind(text).execute(&self.pool).await?;
        Ok(())
    }
    /// Asks the Mind to let go of something. If it never heard about it, there's nothing to ask.
    pub async fn unremember(&self, key: &str) -> Result<()> {
        sqlx::query("delete from mind_note where key = $1 and sent_at is null").bind(key).execute(&self.pool).await?;
        sqlx::query("update mind_note set forget = true, version = version + 1, told_at = null, at = now() where key = $1 and not forget").bind(key).execute(&self.pool).await?;
        Ok(())
    }
    /// Takes the next few things to tell, and marks them as sent before they are.
    pub async fn news(&self, most: i64) -> Result<Vec<Note>> {
        let mut notes: Vec<(sqlx::types::chrono::DateTime<sqlx::types::chrono::Utc>, Note)> = sqlx::query("update mind_note set sent_at = now() where key in (select key from mind_note where told_at is null order by at, key limit $1) returning *").bind(most).fetch_all(&self.pool).await?.iter().map(|row| Ok((row.try_get("at")?, Note { key: row.try_get("key")?, text: row.try_get("text")?, forget: row.try_get("forget")?, version: row.try_get("version")? }))).collect::<Result<_>>()?;
        notes.sort_by(|a, b| (a.0, &a.1.key).cmp(&(b.0, &b.1.key)));
        Ok(notes.into_iter().map(|(_, note)| note).collect())
    }
    /// The Mind said it dealt with this one. If it changed in the meantime, it stays on the list.
    pub async fn told(&self, note: &Note) -> Result<()> {
        let query = if note.forget { "delete from mind_note where key = $1 and version = $2" } else { "update mind_note set told_at = now() where key = $1 and version = $2" };
        sqlx::query(query).bind(&note.key).bind(note.version).execute(&self.pool).await?;
        Ok(())
    }
    /// How many things the Mind knows, and how many are still on their way.
    pub async fn known(&self) -> Result<(i64, i64)> {
        let row = sqlx::query("select count(*) filter (where told_at is not null) as known, count(*) filter (where told_at is null) as waiting from mind_note where key not like 'swyle:%'").fetch_one(&self.pool).await?;
        Ok((row.try_get("known")?, row.try_get("waiting")?))
    }

    // Posts

    pub async fn save_piece(&self, video: Option<&str>, position: usize, piece: &Piece, strikes: &[String], finished: bool) -> Result<()> {
        let words = piece.texts().into_iter().map(|(_, text)| text).collect::<Vec<_>>().join("\n");
        sqlx::query("insert into piece (id, video_id, position, platform, job, title, body, words, strikes, finished) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (id) do update set position = greatest(piece.position, excluded.position), finished = excluded.finished, platform = excluded.platform, job = excluded.job, title = excluded.title, body = excluded.body, words = excluded.words, strikes = excluded.strikes, version = piece.version + 1, updated_at = now()")
            .bind(&piece.id).bind(video).bind(position as i32).bind(piece.platform.as_str()).bind(piece.job.as_str()).bind(&piece.title).bind(Json(piece)).bind(words).bind(strikes).bind(finished).execute(&self.pool).await?;
        Ok(())
    }
    pub async fn read(&self, piece: &str, read: &StrangerRead, cuts: Option<&[Cut]>) -> Result<()> {
        sqlx::query("insert into stranger_read (piece_id, version, read, cuts) values ($1,$2,$3,$4) on conflict (piece_id, version) do update set read = excluded.read, cuts = excluded.cuts").bind(piece).bind(read.version as i32).bind(Json(read)).bind(cuts.map(Json)).execute(&self.pool).await?;
        Ok(())
    }
    pub async fn claims(&self, piece: &str, claims: &[(String, Option<usize>, Option<f64>, bool, String)]) -> Result<()> {
        sqlx::query("delete from claim where piece_id = $1").bind(piece).execute(&self.pool).await?;
        for (text, line, starts, held, repair) in claims { sqlx::query("insert into claim (piece_id, text, line, starts, held, repair) values ($1,$2,$3,$4,$5,$6)").bind(piece).bind(text).bind(line.map(|l| l as i32)).bind(starts).bind(held).bind(repair).execute(&self.pool).await?; }
        Ok(())
    }
    pub async fn drop_piece(&self, id: &str) -> Result<()> { sqlx::query("delete from piece where id = $1").bind(id).execute(&self.pool).await?; Ok(()) }
    pub async fn set_file(&self, id: &str, file: &str, struck: &[String]) -> Result<()> { sqlx::query("update piece set body = body || jsonb_build_object('file', $2::text, 'struck', to_jsonb($3::text[])) where id = $1").bind(id).bind(file).bind(struck).execute(&self.pool).await?; Ok(()) }
    pub async fn set_strikes(&self, id: &str, strikes: &[String]) -> Result<()> { sqlx::query("update piece set strikes = $2, review = 'waiting', updated_at = now() where id = $1").bind(id).bind(strikes).execute(&self.pool).await?; Ok(()) }
    pub async fn pieces(&self, video: &str) -> Result<Vec<StoredPiece>> { sqlx::query("select * from piece where video_id = $1 and finished order by position").bind(video).fetch_all(&self.pool).await?.iter().map(piece).collect() }
    pub async fn piece(&self, id: &str) -> Result<Option<StoredPiece>> { sqlx::query("select * from piece where id = $1").bind(id).fetch_optional(&self.pool).await?.as_ref().map(piece).transpose() }
    /// Everything the creator has said yes to, from every video.
    pub async fn approved(&self, but: Option<&str>) -> Result<Vec<Piece>> {
        sqlx::query("select * from piece where review <> 'waiting' and ($1::text is null or id <> $1) order by approved_at desc nulls last limit 500").bind(but).fetch_all(&self.pool).await?.iter().map(|row| Ok(piece(row)?.piece)).collect()
    }
    pub async fn review(&self, id: &str, review: Review) -> Result<bool> {
        Ok(sqlx::query("update piece set review = $2, approved_at = case when $2 = 'waiting' then null else coalesce(approved_at, now()) end where id = $1").bind(id).bind(review.as_str()).execute(&self.pool).await?.rows_affected() == 1)
    }
    pub async fn posted(&self, id: &str, posted: bool) -> Result<()> { sqlx::query("update piece set posted = $2 where id = $1").bind(id).bind(posted).execute(&self.pool).await?; Ok(()) }

    // House style

    pub async fn rules(&self) -> Result<Vec<Rule>> {
        sqlx::query("select *, to_char(at, 'FMDD Mon') as learned from rule where state = 'accepted' order by at desc").fetch_all(&self.pool).await?.iter().map(|row| Ok(Rule { id: row.try_get("id")?, text: row.try_get("text")?, scope: scope(row.try_get("scope")?)?, from: row.try_get("origin")?, learned: row.try_get("learned")?, uses: row.try_get("uses")?, change: row.try_get::<Option<Json<Change>>, _>("change")?.map(|c| c.0) })).collect()
    }
    /// Keeps a rule the creator said yes to.
    pub async fn accept(&self, rule: &Rule) -> Result<()> {
        sqlx::query("insert into rule (id, text, scope, change, origin, state) values ($1,$2,$3,$4,$5,'accepted') on conflict (id) do update set text = excluded.text, scope = excluded.scope, change = excluded.change, state = 'accepted'").bind(&rule.id).bind(&rule.text).bind(scope_column(&rule.scope)).bind(rule.change.as_ref().map(Json)).bind(&rule.from).execute(&self.pool).await?;
        Ok(())
    }
    pub async fn retire(&self, id: &str) -> Result<bool> { Ok(sqlx::query("update rule set state = 'retired' where id = $1 and state = 'accepted'").bind(id).execute(&self.pool).await?.rows_affected() == 1) }
    pub async fn used(&self, rules: &[String]) -> Result<()> { sqlx::query("update rule set uses = uses + 1 where id = any($1)").bind(rules).execute(&self.pool).await?; Ok(()) }
    pub async fn used_on(&self, rule: &str, posts: usize) -> Result<()> { sqlx::query("update rule set uses = uses + $2 where id = $1").bind(rule).bind(posts as i32).execute(&self.pool).await?; Ok(()) }
    pub async fn corrected(&self, piece: Option<&str>, said: &str, change: Option<&Change>, rule: Option<&str>) -> Result<()> {
        sqlx::query("insert into correction (piece_id, said, change, rule_id) values ($1,$2,$3,$4)").bind(piece).bind(said).bind(change.map(Json)).bind(rule).execute(&self.pool).await?;
        Ok(())
    }
    pub async fn traits(&self) -> Result<Vec<Trait>> {
        sqlx::query("select * from trait order by id").fetch_all(&self.pool).await?.iter().map(|row| Ok(Trait { id: row.try_get("id")?, r#trait: row.try_get("trait")?, detail: row.try_get("detail")?, quote: row.try_get("quote")?, from: row.try_get("origin")?, crossed: row.try_get("crossed")? })).collect()
    }
    pub async fn save_traits(&self, traits: &[Trait]) -> Result<()> {
        for t in traits { sqlx::query("insert into trait (id, trait, detail, quote, origin) values ($1,$2,$3,$4,$5) on conflict (id) do update set trait = excluded.trait, detail = excluded.detail, quote = excluded.quote, origin = excluded.origin").bind(&t.id).bind(&t.r#trait).bind(&t.detail).bind(&t.quote).bind(&t.from).execute(&self.pool).await?; }
        Ok(())
    }
    pub async fn cross_trait(&self, id: &str, crossed: bool) -> Result<()> { sqlx::query("update trait set crossed = $2 where id = $1").bind(id).bind(crossed).execute(&self.pool).await?; Ok(()) }

    // Accounts and what they taught us

    pub async fn accounts(&self) -> Result<Vec<Account>> {
        let patterns = sqlx::query("select * from pattern order by id").fetch_all(&self.pool).await?;
        sqlx::query("select * from account order by array_position(array['tiktok','instagram','youtube','linkedin','x'], platform), id").fetch_all(&self.pool).await?.iter().map(|row| {
            let (id, platform): (String, Platform) = (row.try_get("id")?, parse(row.try_get("platform")?)?);
            let own = patterns.iter().filter(|p| p.try_get::<String, _>("account_id").is_ok_and(|owner| owner == id)).map(|p| Ok(Pattern { id: p.try_get("id")?, text: p.try_get("text")?, status: parse(p.try_get("status")?)?, evidence: p.try_get("evidence")? })).collect::<Result<_>>()?;
            Ok(Account { platform, handle: row.try_get("handle")?, goal: row.try_get("goal")?, learn: row.try_get("learn")?, send: row.try_get("send")?, state: row.try_get("state")?, reads: crate::platforms::reads(platform).to_owned(), audience: row.try_get("audience")?, patterns: own, id })
        }).collect()
    }
    pub async fn save_account(&self, account: &Account) -> Result<()> {
        sqlx::query("insert into account (id, platform, handle, goal, learn, send, state, audience) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (id) do update set handle = excluded.handle, goal = excluded.goal, learn = excluded.learn, send = excluded.send, state = excluded.state, audience = excluded.audience").bind(&account.id).bind(account.platform.as_str()).bind(&account.handle).bind(&account.goal).bind(account.learn).bind(account.send).bind(&account.state).bind(&account.audience).execute(&self.pool).await?;
        Ok(())
    }
    pub async fn save_pattern(&self, account: &str, pattern: &Pattern) -> Result<()> {
        sqlx::query("insert into pattern (id, account_id, text, status, evidence) values ($1,$2,$3,$4,$5) on conflict (id) do update set text = excluded.text, status = excluded.status, evidence = excluded.evidence").bind(&pattern.id).bind(account).bind(&pattern.text).bind(pattern.status.as_str()).bind(&pattern.evidence).execute(&self.pool).await?;
        Ok(())
    }
    /// Counts one more post for or against a lesson, and moves its status when the count says so.
    pub async fn weigh_pattern(&self, id: &str, held: bool) -> Result<()> {
        sqlx::query("update pattern set held = held + $2, broke = broke + $3 where id = $1").bind(id).bind(i32::from(held)).bind(i32::from(!held)).execute(&self.pool).await?;
        sqlx::query("update pattern set status = case when status = 'platform' then status when held >= 3 and held > broke * 2 then 'proven' when broke >= 3 and broke >= held then 'dropped' else 'testing' end, evidence = case when status = 'platform' then evidence else held || ' of ' || (held + broke) || ' posts' end where id = $1").bind(id).execute(&self.pool).await?;
        Ok(())
    }
    /// Removes a lesson. Returns false if it wasn't there.
    pub async fn drop_pattern(&self, account: &str, id: &str) -> Result<bool> { Ok(sqlx::query("delete from pattern where id = $1 and account_id = $2").bind(id).bind(account).execute(&self.pool).await?.rows_affected() == 1) }
    pub async fn forget_account(&self, id: &str) -> Result<()> {
        let mut tx = self.pool.begin().await?;
        sqlx::query("delete from pattern where account_id = $1").bind(id).execute(&mut *tx).await?;
        sqlx::query("delete from result where account_id = $1").bind(id).execute(&mut *tx).await?;
        sqlx::query("update account set state = 'available', learn = false, send = false, handle = '', goal = '', audience = '' where id = $1").bind(id).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok(())
    }
    pub async fn results(&self) -> Result<Vec<Outcome>> { sqlx::query("select outcome from result order by at desc limit 12").fetch_all(&self.pool).await?.iter().map(|row| Ok(row.try_get::<Json<Outcome>, _>("outcome")?.0)).collect() }
    pub async fn save_result(&self, outcome: &Outcome) -> Result<()> {
        sqlx::query("insert into result (piece_id, account_id, title, outcome) values ($1,$2,$3,$4) on conflict (piece_id, account_id) do update set title = excluded.title, outcome = excluded.outcome, at = now()").bind(&outcome.piece_id).bind(&outcome.account_id).bind(&outcome.title).bind(Json(outcome)).execute(&self.pool).await?;
        Ok(())
    }
}
