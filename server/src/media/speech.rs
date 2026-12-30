//! Speech to words with times. whisper.cpp runs inside the server, so audio never leaves it.

use std::{path::Path, sync::Arc};

use anyhow::Result;

use crate::types::Word;

/// Told how much has been heard so far, from 0 to 1.
pub type Heard = Arc<dyn Fn(f64) + Send + Sync>;

pub trait Listener: Send + Sync {
    fn listen(&self, sound: &[f32], heard: Heard) -> Result<Vec<Word>>;
}

/// Turns raw pieces of text with times into words: glues punctuation and split syllables back on,
/// drops sound descriptions, and keeps times in order.
pub fn tidy(pieces: impl IntoIterator<Item = (String, f64, f64)>) -> Vec<Word> {
    let mut words: Vec<Word> = Vec::new();
    let mut aside = false;
    for (raw, start, end) in pieces {
        let text = raw.trim();
        if text.is_empty() || text.starts_with("[_") { continue; }
        // "[Music]" and "(laughs)" are descriptions, not speech.
        if text.starts_with(['[', '(']) { aside = true; }
        if aside { if text.ends_with([']', ')']) { aside = false; } continue; }
        let joins = !raw.starts_with(' ') || text.chars().all(|c| c.is_ascii_punctuation() && c != '$' && c != '#');
        match words.last_mut() {
            Some(last) if joins => { last.text.push_str(text); last.end = last.end.max(end); }
            last => { let from = last.map_or(0.0, |word| word.end).max(start.min(end)); words.push(Word { text: text.to_owned(), start: from, end: end.max(from + 0.04) }); }
        }
    }
    words
}

/// One loudness reading every 10 ms.
const FRAME: usize = 160;
const STEP: f64 = FRAME as f64 / 16000.0;

/// Moves the edges of words onto the silences that are really there, so a cut never clips a word
/// and a caption never lights up during a pause.
pub fn settle(words: &mut [Word], sound: &[f32]) {
    let loud: Vec<f32> = sound.chunks(FRAME).map(|chunk| 10.0 * (chunk.iter().map(|x| x * x).sum::<f32>() / chunk.len() as f32 + 1e-10).log10()).collect();
    if loud.is_empty() || words.is_empty() { return; }
    // Rooms change within a video, so what counts as quiet is judged from the 30 seconds around it.
    let quiet: Vec<bool> = loud.chunks(1500).flat_map(|room| {
        let mut sorted = room.to_vec();
        sorted.sort_by(f32::total_cmp);
        let (floor, voice) = (sorted[sorted.len() / 20], sorted[sorted.len() * 9 / 10]);
        let line = floor + (voice - floor) * 0.3;
        room.iter().map(move |level| voice - floor > 6.0 && *level < line).collect::<Vec<_>>()
    }).collect();
    let frame = |time: f64| ((time / STEP) as usize).min(quiet.len());
    // The longest silence touching `edge`, ignoring the tiny closures inside words like "stop it".
    // One further away belongs to another word.
    let silence = |from: f64, to: f64, edge: f64| -> Option<(f64, f64)> {
        let (mut at, last, mut best) = (frame(from), frame(to), None::<(f64, f64, f64)>);
        while at < last {
            if !quiet[at] { at += 1; continue; }
            // A silence already going on where the search begins started earlier.
            let mut first = at;
            while first > 0 && quiet[first - 1] { first -= 1; }
            while at < last && quiet[at] { at += 1; }
            let (start, end) = (first as f64 * STEP, at as f64 * STEP);
            let away = (start - edge).max(edge - end).max(0.0);
            let score = end - start - away * 0.5;
            if end - start >= 0.06 && away <= 0.12 && best.is_none_or(|(_, _, most)| score > most) { best = Some((start, end, score)); }
        }
        best.map(|(start, end, _)| (start, end))
    };
    let length = sound.len() as f64 / 16000.0;
    if let Some((_, end)) = silence(0.0, words[0].end, 0.0) { words[0].start = end.min(words[0].end - 0.04).max(0.0); }
    for at in 0..words.len() {
        let (start, end) = (words[at].start, words[at].end);
        let next = words.get(at + 1).map_or(length, |word| word.end);
        let Some((stop, go)) = silence(start + (end - start) * 0.4, next, end) else { continue };
        words[at].end = stop.max(start + 0.04);
        if let Some(word) = words.get_mut(at + 1) { word.start = go.min(word.end - 0.04).max(stop); }
    }
    // Nobody pauses in the middle of a word. If one still spans a pause, keep the side with the voice.
    for word in words {
        let Some((stop, go)) = silence(word.start, word.end, (word.start + word.end) / 2.0).filter(|(stop, go)| go - stop >= 0.25) else { continue };
        if word.end - go >= stop - word.start { word.start = go.min(word.end - 0.04); } else { word.end = stop.max(word.start + 0.04); }
    }
}

#[cfg(feature = "speech")]
pub struct Whisper { context: whisper_rs::WhisperContext, threads: i32, language: String }

#[cfg(feature = "speech")]
impl Whisper {
    pub fn open(model: &Path, threads: usize, language: &str) -> Result<Self> {
        whisper_rs::install_logging_hooks();
        let mut setup = whisper_rs::WhisperContextParameters::default();
        // Plain token times drift by up to a second and a half. Aligning against what the model
        // listened to keeps them close enough to cut on, but each model needs its own preset.
        if let Some(model_preset) = preset(model) { setup.dtw_parameters.mode = whisper_rs::DtwMode::ModelPreset { model_preset }; }
        let context = whisper_rs::WhisperContext::new_with_params(model, setup)?;
        Ok(Self { context, threads: threads as i32, language: language.to_owned() })
    }
}

#[cfg(feature = "speech")]
impl Whisper {
    /// The language of the first half minute.
    fn spoken(state: &mut whisper_rs::WhisperState, sound: &[f32], threads: usize) -> Result<String> {
        state.pcm_to_mel(&sound[..sound.len().min(30 * 16_000)], threads)?;
        let (id, _) = state.lang_detect(0, threads)?;
        let language = whisper_rs::get_lang_str(id).unwrap_or("en").to_owned();
        tracing::info!(language, "heard the language");
        Ok(language)
    }
}
fn manner(language: &str) -> Option<&'static str> {
    Some(match language {
        "en" => "Hi, everyone. Welcome back! Today I'm trying something new, and honestly? It's easier than it looks. Okay, let's go.",
        "id" => "Halo, semuanya. Selamat datang kembali! Hari ini aku mau coba sesuatu yang baru. Susah nggak, sih? Ternyata gampang, kok. Oke, yuk kita mulai.",
        _ => return None,
    })
}

#[cfg(feature = "speech")]
fn preset(model: &Path) -> Option<whisper_rs::DtwModelPreset> {
    use whisper_rs::DtwModelPreset::*;
    let name = model.file_name()?.to_str()?;
    [("large-v3-turbo", LargeV3Turbo), ("large-v3", LargeV3), ("large-v2", LargeV2), ("large-v1", LargeV1), ("medium.en", MediumEn), ("medium", Medium), ("small.en", SmallEn), ("small", Small), ("base.en", BaseEn), ("base", Base), ("tiny.en", TinyEn), ("tiny", Tiny)].into_iter().find(|(part, _)| name.contains(part)).map(|(_, preset)| preset)
}

#[cfg(feature = "speech")]
impl Listener for Whisper {
    fn listen(&self, sound: &[f32], heard: Heard) -> Result<Vec<Word>> {
        use whisper_rs::{FullParams, SamplingStrategy};
        let mut state = self.context.create_state()?;
        let mut params = FullParams::new(SamplingStrategy::BeamSearch { beam_size: 5, patience: -1.0 });
        let language = if self.language == "auto" { Self::spoken(&mut state, sound, self.threads as usize)? } else { self.language.clone() };
        params.set_language(Some(&language));
        // The model copies the manner of what came before. Without this, casual speech often comes
        // back with no full stops at all, and nobody can tell where a sentence ends.
        if let Some(manner) = manner(&language) { params.set_initial_prompt(manner); }
        params.set_n_threads(self.threads);
        params.set_token_timestamps(true);
        params.set_print_special(false);
        params.set_print_progress(false);
        params.set_print_realtime(false);
        params.set_print_timestamps(false);
        params.set_progress_callback_safe(move |percent: i32| heard(f64::from(percent.clamp(0, 100)) / 100.0));
        state.full(params, sound)?;
        let mut pieces = Vec::new();
        let mut before = 0.0;
        for segment in state.as_iter() {
            for index in 0..segment.n_tokens() {
                let Some(token) = segment.get_token(index) else { continue };
                let data = token.token_data();
                // The aligned time is where a token ends, so it starts where the one before it ended.
                let (start, end) = if data.t_dtw >= 0 { (before, data.t_dtw as f64 / 100.0) } else { (data.t0 as f64 / 100.0, data.t1 as f64 / 100.0) };
                let text = token.to_str_lossy()?.into_owned();
                if !text.starts_with("[_") { before = end; }
                pieces.push((text, start, end));
            }
        }
        let mut words = tidy(pieces);
        settle(&mut words, sound);
        Ok(words)
    }
}

#[cfg(not(feature = "speech"))]
pub struct Whisper;
#[cfg(not(feature = "speech"))]
impl Whisper { pub fn open(_: &Path, _: usize, _: &str) -> Result<Self> { anyhow::bail!("This build has no speech engine") } }
#[cfg(not(feature = "speech"))]
impl Listener for Whisper { fn listen(&self, _: &[f32], _: Heard) -> Result<Vec<Word>> { anyhow::bail!("This build has no speech engine") } }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_end_where_the_voice_does() {
        // Voice from 0.5 to 1.0 and from 1.6 to 2.0, silence around it.
        let sound: Vec<f32> = (0..16000 * 3).map(|n| { let t = n as f64 / 16000.0; if (0.5..1.0).contains(&t) || (1.6..2.0).contains(&t) { (t * 1400.0).sin() as f32 * 0.4 } else { 0.001 } }).collect();
        let mut words = [("sweet", 0.0, 1.3), ("spot", 1.3, 2.4)].map(|(text, start, end)| Word { text: text.into(), start, end });
        settle(&mut words, &sound);
        for (word, (start, end)) in words.iter().zip([(0.5, 1.0), (1.6, 2.0)]) { assert!((word.start - start).abs() < 0.03 && (word.end - end).abs() < 0.03, "{word:?}"); }
        // The pause after "spot" is not the pause before it.
        let mut words = [("sweet", 0.4, 0.8), ("spot", 0.8, 1.5), ("it", 1.5, 2.1)].map(|(text, start, end)| Word { text: text.into(), start, end });
        settle(&mut words, &sound);
        assert!((words[0].end - 0.8).abs() < 0.01 && (words[1].end - 1.0).abs() < 0.03 && (words[2].start - 1.6).abs() < 0.03, "{words:?}");
        // Without any silence the times stay as they were.
        let mut words = [Word { text: "on".into(), start: 0.2, end: 0.6 }];
        settle(&mut words, &vec![0.2; 16000]);
        assert_eq!((words[0].start, words[0].end), (0.2, 0.6));
    }

    #[test]
    fn syllables_and_punctuation_find_their_word() {
        let words = tidy([(" Watch", 0.0, 0.3), (" the", 0.3, 0.4), (" or", 0.4, 0.5), ("ange", 0.5, 0.8), (".", 0.8, 0.8), ("[_TT_50]", 0.8, 0.8), (" [Music]", 1.0, 2.0), (" (laughs", 2.0, 2.1), (")", 2.1, 2.2), (" It", 2.5, 2.6), ("'s", 2.6, 2.7), (" round", 2.65, 3.0)].map(|(text, start, end)| (text.to_owned(), start, end)));
        assert_eq!(words.iter().map(|word| word.text.as_str()).collect::<Vec<_>>(), ["Watch", "the", "orange.", "It's", "round"]);
        assert!(words.windows(2).all(|pair| pair[0].end <= pair[1].start));
    }
}
