//! The hook and the word-by-word captions, as a subtitle file FFmpeg burns in.

use crate::types::Cut;

const HEAD: &str = "[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Hook,HookFace,150,&H00F7FDFF,&H00F7FDFF,&H8C1C1217,&H8C1C1217,0,0,0,0,100,100,0,0,1,0,4,8,110,110,210,1\nStyle: Word,WordFace,98,&H00F7FDFF,&H00F7FDFF,&H8C1C1217,&H8C1C1217,0,0,0,0,100,100,0,0,1,0,4,2,90,90,470,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n";
const LIT: &str = "{\\c&H1FC9FF&}";
const PLAIN: &str = "{\\c&HF7FDFF&}";
/// How long the hook stays. The web player uses the same number.
pub const HOOK_SECONDS: f64 = 2.2;
pub const HOOK_SIZE: f32 = 150.0;
/// Poster lines sit closer than a subtitle renderer would put them.
const HOOK_LEADING: f32 = HOOK_SIZE * 0.68;

fn stamp(seconds: f64) -> String {
    let cs = (seconds.max(0.0) * 100.0).round() as u64;
    format!("{}:{:02}:{:02}.{:02}", cs / 360_000, cs / 6_000 % 60, cs / 100 % 60, cs % 100)
}
fn safe(text: &str) -> String { text.replace(['{', '}', '\n', '\r'], " ").replace('\\', "/") }

pub fn ass(hook: &[String], cuts: &[Cut]) -> String {
    let mut out = HEAD.to_owned();
    for (i, line) in hook.iter().enumerate() { out += &format!("Dialogue: 1,{},{},Hook,,0,0,0,,{{\\an8\\pos(540,{:.0})}}{}\n", stamp(0.0), stamp(HOOK_SECONDS), 190.0 + i as f32 * HOOK_LEADING, safe(line)); }
    let mut groups = Vec::new();
    for cut in cuts {
        let mut from = 0;
        for (i, word) in cut.words.iter().enumerate() {
            if i - from == 3 || word.text.ends_with(['.', ',', '?', '!']) || i + 1 == cut.words.len() { groups.push((&cut.words[from..=i], cut.end)); from = i + 1; }
        }
    }
    for (g, (words, cut_end)) in groups.iter().enumerate() {
        let next = groups.get(g + 1).map_or(f64::INFINITY, |(words, _)| words[0].start - 0.08);
        for (i, now) in words.iter().enumerate() {
            let start = if i == 0 { now.start - 0.08 } else { now.start };
            let end = words.get(i + 1).map_or((now.end + 0.5).min(next).min(*cut_end), |after| after.start);
            if end - start < 0.01 { continue; }
            let text = words.iter().enumerate().map(|(j, word)| if i == j { format!("{LIT}{}{PLAIN}", safe(&word.text)) } else { safe(&word.text) }).collect::<Vec<_>>().join(" ");
            out += &format!("Dialogue: 0,{},{},Word,,0,0,0,,{text}\n", stamp(start), stamp(end));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{Span, Word};

    #[test]
    fn one_word_is_lit_at_a_time_and_lines_never_overlap() {
        let words: Vec<Word> = "Watch the orange. I only move {this} lamp".split(' ').enumerate().map(|(i, text)| Word { text: text.into(), start: i as f64 * 0.4, end: i as f64 * 0.4 + 0.3 }).collect();
        let text = ass(&["ONLY THE LAMP".into()], &[Cut { moment_id: "m".into(), start: 0.0, end: 3.4, words, source: Span { start: 0.0, end: 3.4 }, focus: 0.5 }]);
        let spoken: Vec<_> = text.lines().filter(|line| line.contains(",Word,")).collect();
        assert_eq!(spoken.len(), 8);
        assert!(spoken.iter().all(|line| line.matches(LIT).count() == 1));
        assert!(!text.contains("{this}"), "braces would be read as commands");
        let times: Vec<(&str, &str)> = spoken.iter().map(|line| { let mut parts = line.split(','); parts.next(); (parts.next().unwrap(), parts.next().unwrap()) }).collect();
        assert!(times.windows(2).all(|pair| pair[0].1 <= pair[1].0), "{times:?}");
        assert!(text.contains("ONLY THE LAMP"));
    }

    #[test]
    fn clock_has_centiseconds() { assert_eq!(stamp(3661.239), "1:01:01.24"); }
}
