//! Where a cut may start and end, and what is left of it after words are struck out.

use std::collections::HashSet;

use crate::types::{Cut, Line, Span, Word};

/// Longest silence kept in front of the first word and after the last one.
const LEAD: f64 = 0.12;
const TAIL: f64 = 0.28;

pub fn ends(text: &str) -> bool { text.trim_end_matches(['"', '”', '’', ')']).ends_with(['.', '?', '!', '…']) }
/// Whether the full stops in a transcript can be trusted to mark sentences.
fn punctuated(words: &[Word]) -> bool { words.len() < 40 || words.iter().filter(|word| ends(&word.text)).count() * 40 >= words.len() }

/// Splits speech into lines that end where a person would breathe: after a sentence, in a long
/// pause, or at the widest gap once a line gets too long to cut cleanly.
pub fn lines(words: &[Word]) -> Vec<Line> {
    const LONG: usize = 16;
    // Some speech is written down without a single full stop. Then shorter pauses have to do.
    let pause = if punctuated(words) { 0.55 } else { 0.3 };
    let mut result = Vec::new();
    let mut first = 0;
    let mut push = |first: usize, last: usize| {
        let text = words[first..=last].iter().map(|word| word.text.as_str()).collect::<Vec<_>>().join(" ");
        result.push(Line { first, last, start: words[first].start, end: words[last].end, text });
    };
    let mut at = 0;
    while at < words.len() {
        let last = at + 1 == words.len();
        let gap = if last { f64::INFINITY } else { words[at + 1].start - words[at].end };
        if last || gap >= pause || ends(&words[at].text) {
            push(first, at);
            first = at + 1;
        } else if at - first + 1 >= LONG {
            // Break in the widest gap of the second half, so neither side is a stump.
            let middle = first + LONG / 2;
            let split = (middle..at).max_by(|a, b| (words[a + 1].start - words[*a].end).total_cmp(&(words[b + 1].start - words[*b].end))).unwrap_or(at);
            push(first, split);
            first = split + 1;
        }
        at += 1;
    }
    result
}

/// The source range for a run of words, with a little air that never reaches a neighbouring word.
pub fn breathe(words: &[Word], first: usize, last: usize, duration: f64) -> Span {
    let before = if first == 0 { words[0].start } else { (words[first].start - words[first - 1].end) / 2.0 };
    let after = if last + 1 >= words.len() { duration - words[last].end } else { (words[last + 1].start - words[last].end) / 2.0 };
    Span { start: words[first].start - before.clamp(0.0, LEAD), end: words[last].end + after.clamp(0.0, TAIL) }
}

/// Puts source ranges one after another on a post's own timeline.
pub fn assemble(words: &[Word], parts: &[(String, usize, usize, f64)], duration: f64) -> Vec<Cut> {
    let mut at = 0.0;
    parts.iter().map(|(moment_id, first, last, focus)| {
        let source = breathe(words, *first, *last, duration);
        let start = at;
        at += source.end - source.start;
        let shift = start - source.start;
        Cut {
            moment_id: moment_id.clone(), start, end: at, source, focus: focus.clamp(0.0, 1.0),
            words: words[*first..=*last].iter().map(|word| Word { text: word.text.clone(), start: word.start + shift, end: word.end + shift }).collect(),
        }
    }).collect()
}

/// Removes struck words. Keys are `cut:word`, as the web app writes them. What is left is a new
/// list of cuts whose edges still fall between words.
pub fn without(cuts: &[Cut], struck: &HashSet<String>) -> Vec<Cut> {
    let mut parts = Vec::new();
    for (c, cut) in cuts.iter().enumerate() {
        let shift = cut.source.start - cut.start;
        let mut run: Option<(usize, usize)> = None;
        let mut runs = Vec::new();
        for w in 0..cut.words.len() {
            if struck.contains(&format!("{c}:{w}")) { runs.extend(run.take()); } else { run = Some(run.map_or((w, w), |(first, _)| (first, w))); }
        }
        runs.extend(run);
        for (first, last) in runs {
            // The edge of a cut keeps the air it had; an inner edge stops halfway to the struck word.
            let start = if first == 0 { cut.start } else { let gap = cut.words[first].start - cut.words[first - 1].end; cut.words[first].start - (gap / 2.0).clamp(0.0, LEAD) };
            let end = if last + 1 == cut.words.len() { cut.end } else { let gap = cut.words[last + 1].start - cut.words[last].end; cut.words[last].end + (gap / 2.0).clamp(0.0, TAIL) };
            parts.push((cut, first, last, Span { start: start + shift, end: end + shift }));
        }
    }
    let mut at = 0.0;
    parts.into_iter().map(|(cut, first, last, source)| {
        let (start, shift) = (at, at - source.start);
        at += source.end - source.start;
        let back = cut.source.start - cut.start;
        Cut { moment_id: cut.moment_id.clone(), start, end: at, source, focus: cut.focus, words: cut.words[first..=last].iter().map(|word| Word { text: word.text.clone(), start: word.start + back + shift, end: word.end + back + shift }).collect() }
    }).collect()
}

pub fn length(cuts: &[Cut]) -> f64 {
    cuts.last().map_or(0.0, |cut| cut.end)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn say(text: &str, start: f64) -> Vec<Word> {
        let mut at = start;
        text.split(' ').map(|word| { let w = Word { text: word.to_owned(), start: at, end: at + 0.3 }; at += 0.4; w }).collect()
    }

    #[test]
    fn a_line_ends_with_the_sentence_or_a_pause() {
        let mut words = say("Watch the orange. I only move the lamp", 0.0);
        words.extend(say("and then it turns", 10.0));
        let lines = lines(&words);
        assert_eq!(lines.iter().map(|line| line.text.as_str()).collect::<Vec<_>>(), ["Watch the orange.", "I only move the lamp", "and then it turns"]);
        assert_eq!((lines[1].first, lines[1].last), (3, 7));
    }

    #[test]
    fn a_long_ramble_is_split_at_its_widest_gap() {
        let mut words = say(&vec!["word"; 30].join(" "), 0.0);
        for word in &mut words[11..] { word.start += 0.3; word.end += 0.3; }
        let lines = lines(&words);
        assert_eq!(lines[0].last, 10);
        assert_eq!(lines.iter().map(|line| line.last - line.first + 1).sum::<usize>(), 30);
    }

    #[test]
    fn air_never_reaches_the_next_word() {
        let words = say("a b c", 1.0);
        let span = breathe(&words, 1, 1, 60.0);
        assert!(span.start > words[0].end && span.end < words[2].start);
    }

    #[test]
    fn pieces_from_different_minutes_sit_next_to_each_other() {
        let mut words = say("light is flat.", 38.0);
        words.extend(say("that's your passport.", 520.0));
        let cuts = assemble(&words, &[("joke".into(), 0, 2, 0.5), ("setup".into(), 3, 5, 0.5)], 860.0);
        assert_eq!(cuts[0].start, 0.0);
        assert!((cuts[0].end - cuts[1].start).abs() < 1e-9);
        assert!(cuts[1].words[0].start >= cuts[1].start && cuts[1].words[2].end <= cuts[1].end + 1e-9);
        assert!((cuts[1].source.start - 520.0).abs() < 0.2);
    }

    #[test]
    fn striking_words_leaves_clean_edges_and_keeps_the_rest_in_sync() {
        let words = say("so basically watch the orange now", 5.0);
        let cuts = assemble(&words, &[("m".into(), 0, 5, 0.5)], 60.0);
        let left = without(&cuts, &HashSet::from(["0:0".to_owned(), "0:1".to_owned(), "0:4".to_owned()]));
        assert_eq!(left.iter().map(|cut| cut.words.iter().map(|w| w.text.as_str()).collect::<Vec<_>>().join(" ")).collect::<Vec<_>>(), ["watch the", "now"]);
        assert_eq!(left[0].start, 0.0);
        for cut in &left {
            assert!(cut.words[0].start >= cut.start - 1e-9 && cut.words.last().unwrap().end <= cut.end + 1e-9);
            // A word on the new timeline still points at the same instant of the source.
            let source = cut.words[0].start - cut.start + cut.source.start;
            assert!(words.iter().any(|word| (word.start - source).abs() < 1e-6));
        }
        assert!(length(&left) < length(&cuts));
    }

    #[test]
    fn nothing_left_means_no_cuts() {
        let cuts = assemble(&say("a b", 0.0), &[("m".into(), 0, 1, 0.5)], 9.0);
        assert!(without(&cuts, &HashSet::from(["0:0".to_owned(), "0:1".to_owned()])).is_empty());
    }
}
