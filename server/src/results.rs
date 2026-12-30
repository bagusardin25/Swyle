//! Ties "dropped at 0:04" to what was being said at 0:04.

use crate::types::{Drop, Word};

/// Where the most people left at once, leaving out the very end. `retention` has one value per
/// half second.
pub fn steepest(retention: &[f64]) -> Option<(f64, f64)> {
    const WINDOW: usize = 4;
    if retention.len() <= WINDOW { return None; }
    let last = retention.len() - WINDOW;
    (0..last).map(|i| (i, retention[i] - retention[i + WINDOW])).filter(|(_, lost)| *lost > 0.0).max_by(|a, b| a.1.total_cmp(&b.1)).map(|(i, lost)| ((i + WINDOW / 2) as f64 / 2.0, lost))
}

/// The words around a moment, stopping at sentence ends.
pub fn said_at(words: &[Word], at: f64) -> String {
    let Some(centre) = words.iter().rposition(|word| word.start <= at).or(if words.is_empty() { None } else { Some(0) }) else { return String::new() };
    let ends = |i: usize| words[i].text.ends_with(['.', '?', '!']);
    let mut from = centre;
    while from > 0 && centre - from < 7 && !ends(from - 1) { from -= 1; }
    let mut to = centre;
    while to + 1 < words.len() && to - centre < 7 && !ends(to) { to += 1; }
    words[from..=to].iter().map(|word| word.text.as_str()).collect::<Vec<_>>().join(" ").trim_end_matches(['.', ',']).to_owned()
}

pub fn drop_point(retention: &[f64], words: &[Word]) -> Drop {
    steepest(retention).map_or_else(Drop::default, |(at, _)| Drop { at, said: said_at(words, at), lesson: String::new() })
}

/// The curve as sentences with a share after each, which is how Nadia reads it.
pub fn spelled(retention: &[f64], words: &[Word]) -> String {
    let share = |at: f64| retention.get(((at * 2.0).round() as usize).min(retention.len().saturating_sub(1))).copied().unwrap_or(0.0);
    let mut out = Vec::new();
    let mut from = 0;
    for (i, word) in words.iter().enumerate() {
        if word.text.ends_with(['.', '?', '!']) || i + 1 == words.len() {
            out.push(format!("{:.1}s “{}” then {:.0}% were still watching", words[from].start, words[from..=i].iter().map(|w| w.text.as_str()).collect::<Vec<_>>().join(" "), share(word.end) * 100.0));
            from = i + 1;
        }
    }
    out.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_drop_lands_on_the_words_people_left_on() {
        let words: Vec<Word> = "Hi everyone, it's Rani again. Your white plate isn't grey.".split(' ').enumerate().map(|(i, text)| Word { text: text.into(), start: i as f64, end: i as f64 + 0.9 }).collect();
        let mut curve = vec![1.0; 21];
        for (i, value) in curve.iter_mut().enumerate().skip(5) { *value = if i < 9 { 1.0 - (i as f64 - 4.0) * 0.12 } else { 0.5 }; }
        let drop = drop_point(&curve, &words);
        assert!((2.0..=4.5).contains(&drop.at), "{}", drop.at);
        assert_eq!(drop.said, "Hi everyone, it's Rani again");
        assert!(spelled(&curve, &words).lines().count() == 2);
    }

    #[test]
    fn a_flat_curve_has_no_drop() { assert!(steepest(&[0.9; 30]).is_none() && steepest(&[1.0]).is_none()); }
}
