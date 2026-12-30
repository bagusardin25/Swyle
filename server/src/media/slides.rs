//! Carousel slides and context cards, drawn from the creator's own frames.

use std::path::Path;

use anyhow::{Context, Result};
use base64::{Engine, engine::general_purpose::STANDARD};
use resvg::{tiny_skia, usvg};

const W: f32 = 1080.0;
const H: f32 = 1350.0;

pub struct Studio { fonts: usvg::FontdbResolver, hook: Vec<u8>, word: Vec<u8> }

impl Studio {
    pub fn open(folder: &Path) -> Result<Self> {
        let read = |name: &str| std::fs::read(folder.join(name)).with_context(|| format!("The font {name} is missing from {}", folder.display()));
        let (hook, word) = (read("HookFace.ttf")?, read("WordFace.ttf")?);
        let mut fonts = usvg::fontdb::Database::new();
        fonts.load_font_data(hook.clone());
        fonts.load_font_data(word.clone());
        Ok(Self { fonts: usvg::FontdbResolver::new(move || fonts), hook, word })
    }

    fn wrap(font: &[u8], size: f32, room: f32, text: &str) -> Vec<String> {
        let face = ttf_parser::Face::parse(font, 0).expect("checked when opened");
        let unit = size / f32::from(face.units_per_em());
        let wide = |text: &str| text.chars().filter_map(|c| face.glyph_index(c)).filter_map(|glyph| face.glyph_hor_advance(glyph)).map(|w| f32::from(w) * unit).sum::<f32>();
        let mut lines: Vec<String> = Vec::new();
        for word in text.split_whitespace() {
            match lines.last_mut() {
                Some(line) if wide(&format!("{line} {word}")) <= room => { line.push(' '); line.push_str(word); }
                _ => lines.push(word.to_owned()),
            }
        }
        lines
    }

    /// The hook split into lines the way a poster would be, at the size captions use.
    pub fn hook_lines(&self, text: &str) -> Vec<String> {
        let face = ttf_parser::Face::parse(&self.hook, 0).expect("checked when opened");
        // Subtitle sizes count the whole line box, fonts count the em square.
        let tall = face.tables().os2.map_or(f32::from(face.height()), |os2| f32::from(os2.windows_ascender()) - f32::from(os2.windows_descender()));
        let em = crate::media::captions::HOOK_SIZE * f32::from(face.units_per_em()) / tall;
        let text = text.to_uppercase();
        let lines = Self::wrap(&self.hook, em, 840.0, &text);
        // Narrow the column while the count stays the same, so no word is left alone on the last line.
        (1..16).map(|step| Self::wrap(&self.hook, em, 840.0 - step as f32 * 30.0, &text)).take_while(|narrow| narrow.len() == lines.len()).last().unwrap_or(lines)
    }

    /// Returns a PNG. `frame` is a JPEG from the video.
    pub fn slide(&self, frame: Option<&[u8]>, heading: &str, body: &str) -> Result<Vec<u8>> {
        let edge = W * 0.07;
        let mut text = String::new();
        let mut y = edge + W * 0.1;
        for line in Self::wrap(&self.hook, W * 0.12, W - edge * 2.0, &heading.to_uppercase()) { text += &format!("<text x='{edge}' y='{y}' font-family='HookFace' font-size='{}'>{}</text>", W * 0.12, xml(&line)); y += W * 0.108; }
        y += W * 0.005;
        for line in Self::wrap(&self.word, W * 0.048, W * 0.8, body) { text += &format!("<text x='{edge}' y='{y}' font-family='WordFace' font-size='{}'>{}</text>", W * 0.048, xml(&line)); y += W * 0.066; }
        // Dark enough behind the words to read them over a bright shop or a face, then gone.
        let shade = (y + W * 0.24).min(H);
        let picture = frame.map_or(String::new(), |jpeg| format!("<image href='data:image/jpeg;base64,{}' width='{W}' height='{H}' preserveAspectRatio='xMidYMid slice'/>", STANDARD.encode(jpeg)));
        let svg = format!("<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}' viewBox='0 0 {W} {H}'><defs><filter id='s' x='-20%' y='-20%' width='140%' height='140%'><feDropShadow dx='0' dy='5' stdDeviation='14' flood-color='#000' flood-opacity='.55'/></filter><linearGradient id='d' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#17121c' stop-opacity='.86'/><stop offset='.55' stop-color='#17121c' stop-opacity='.72'/><stop offset='1' stop-color='#17121c' stop-opacity='0'/></linearGradient></defs><rect width='{W}' height='{H}' fill='#17121c'/>{picture}<rect width='{W}' height='{shade}' fill='url(#d)'/><g fill='#fffdf7' filter='url(#s)'>{text}</g></svg>");
        let resolvers = usvg::Resolvers { font: &self.fonts, ..Default::default() };
        let tree = usvg::Tree::from_str(&svg, &usvg::Options::default(), &resolvers)?;
        let mut canvas = tiny_skia::Pixmap::new(W as u32, H as u32).context("no room for a slide")?;
        resvg::render(&tree, tiny_skia::Transform::identity(), &mut canvas.as_mut());
        Ok(canvas.encode_png()?)
    }
}

fn xml(text: &str) -> String { text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;") }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_slide_has_words_on_it_and_long_ones_wrap() {
        let studio = Studio::open(Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/fonts"))).unwrap();
        let png = studio.slide(None, "Same orange. Four lights.", "Nothing <on> this table & moves except the lamp.").unwrap();
        let image = tiny_skia::Pixmap::decode_png(&png).unwrap();
        assert_eq!((image.width(), image.height()), (1080, 1350));
        assert!(image.pixels().iter().filter(|p| p.red() > 240).count() > 20_000, "the heading should be drawn");
        assert!(Studio::wrap(&studio.hook, 130.0, 900.0, "SAME ORANGE. FOUR LIGHTS.").len() >= 2);
    }
}
