//! Everything that touches video goes through one gate, so a busy team never starves the machine.

use std::{path::{Path, PathBuf}, process::Stdio, sync::Arc, time::Duration};

use anyhow::{Context, Result, bail};
use tokio::{process::Command, sync::{OnceCell, Semaphore}};

use crate::types::Cut;

#[derive(Clone)]
pub struct Ffmpeg { bin: PathBuf, gate: Arc<Semaphore>, threads: String, card: Arc<OnceCell<bool>> }

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Probe { pub duration: f64, pub width: u32, pub height: u32, pub sound: bool }

/// Finished vertical video, and the same without captions for the app, which draws its own.
pub struct Rendered<'a> { pub clean: &'a Path, pub captioned: Option<(&'a Path, &'a Path, &'a Path)>, pub poster: &'a Path }

pub const WIDE: u32 = 1080;
pub const TALL: u32 = 1920;

impl Ffmpeg {
    pub fn new(bin: impl Into<PathBuf>, parallel: usize, threads: usize) -> Self {
        Self { bin: bin.into(), gate: Arc::new(Semaphore::new(parallel.max(1))), threads: threads.max(1).to_string(), card: Arc::default() }
    }
    /// Never uses the graphics card, even if there is one.
    pub fn on_processor(self) -> Self { Self { card: Arc::new(OnceCell::new_with(Some(false))), ..self } }
    /// Whether an NVIDIA card can encode here. Tried once, because having the encoder built in says nothing about the machine.
    async fn has_card(&self) -> bool {
        *self.card.get_or_init(|| async { self.run(&args(["-f", "lavfi", "-i", "color=black:s=640x640:d=0.2", "-c:v", "h264_nvenc", "-f", "null", "-"]), Duration::from_secs(20)).await.is_ok() }).await
    }

    async fn run(&self, args: &[String], limit: Duration) -> Result<(Vec<u8>, String)> {
        let _turn = self.gate.acquire().await?;
        let mut command = Command::new(&self.bin);
        command.args(["-hide_banner", "-nostdin", "-y"]).args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
        #[cfg(windows)]
        command.creation_flags(0x0800_0000);
        let output = tokio::time::timeout(limit, command.output()).await.context("FFmpeg took too long and was stopped")?.with_context(|| format!("FFmpeg could not start from {}", self.bin.display()))?;
        let log = String::from_utf8_lossy(&output.stderr).into_owned();
        if !output.status.success() {
            let tail: Vec<_> = log.lines().rev().filter(|line| !line.trim().is_empty()).take(4).collect();
            bail!("FFmpeg failed: {}", tail.into_iter().rev().collect::<Vec<_>>().join(" | "));
        }
        Ok((output.stdout, log))
    }

    pub async fn probe(&self, file: &Path) -> Result<Probe> {
        // Reading one frame makes FFmpeg print the header and still exit cleanly.
        let (_, log) = self.run(&args(["-i", &path(file), "-frames:v", "1", "-f", "null", "-"]), Duration::from_secs(60)).await.context("This file isn't a video we can read")?;
        parse_probe(&log).context("This file isn't a video we can read")
    }

    /// The whole soundtrack as 16 kHz mono samples.
    pub async fn sound(&self, file: &Path) -> Result<Vec<f32>> {
        let (bytes, _) = self.run(&args(["-i", &path(file), "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"]), Duration::from_secs(600)).await?;
        Ok(bytes.as_chunks::<4>().0.iter().map(|b| f32::from_le_bytes(*b)).collect())
    }

    /// Times where the picture changes a lot.
    pub async fn scenes(&self, file: &Path) -> Result<Vec<f64>> {
        let (_, log) = self.run(&args(["-i", &path(file), "-an", "-vf", "fps=4,scale=320:-2,select='gt(scene,0.18)',showinfo", "-f", "null", "-"]), Duration::from_secs(900)).await?;
        Ok(log.lines().filter(|line| line.contains("pts_time:")).filter_map(|line| line.split("pts_time:").nth(1)?.split_whitespace().next()?.parse().ok()).collect())
    }

    /// One frame as a JPEG, small enough to show a model.
    pub async fn frame(&self, file: &Path, at: f64, width: u32) -> Result<Vec<u8>> {
        let (bytes, _) = self.run(&args(["-ss", &format!("{:.3}", at.max(0.0)), "-i", &path(file), "-frames:v", "1", "-vf", &format!("scale={width}:-2"), "-q:v", "4", "-f", "image2pipe", "-c:v", "mjpeg", "-"]), Duration::from_secs(60)).await?;
        if bytes.is_empty() { bail!("There is no picture at {at:.1} seconds"); }
        Ok(bytes)
    }

    /// A moment in its original frame, for "Why this?".
    pub async fn excerpt(&self, file: &Path, start: f64, end: f64, out: &Path, poster: &Path) -> Result<()> {
        let length = format!("{:.3}", end - start);
        self.run(&args(["-ss", &format!("{start:.3}"), "-t", &length, "-i", &path(file), "-vf", "scale='min(1280,iw)':-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-threads", &self.threads, &path(out),
            "-ss", &format!("{:.3}", (end - start) * 0.6), "-frames:v", "1", "-vf", "scale='min(960,iw)':-2", "-q:v", "3", &path(poster)]), Duration::from_secs(300)).await?;
        Ok(())
    }

    /// Cuts, joins, frames, levels and captions a vertical video in one pass.
    pub async fn render(&self, file: &Path, sound: bool, cuts: &[Cut], out: Rendered<'_>) -> Result<()> {
        if self.has_card().await {
            // A card can be busy or out of memory. The processor always works.
            match self.encode(file, sound, cuts, &out, true).await { Ok(()) => return Ok(()), Err(error) => tracing::warn!("the graphics card didn't finish: {error:#}") }
        }
        self.encode(file, sound, cuts, &out, false).await
    }
    async fn encode(&self, file: &Path, sound: bool, cuts: &[Cut], out: &Rendered<'_>, card: bool) -> Result<()> {
        if cuts.is_empty() { bail!("There is nothing left to show"); }
        let mut list: Vec<String> = Vec::new();
        for cut in cuts { list.extend(args(["-ss", &format!("{:.3}", cut.source.start), "-t", &format!("{:.3}", cut.source.end - cut.source.start), "-i", &path(file)])); }
        let graph = graph(cuts, sound, out.captioned.map(|(_, captions, fonts)| (captions, fonts)));
        list.extend(args(["-filter_complex", &graph]));
        let coder = if card { args(["-c:v", "h264_nvenc", "-preset", "p5", "-tune", "hq", "-rc", "vbr", "-cq", "22", "-b:v", "0"]) } else { args(["-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-threads", &self.threads]) };
        let video = |target: &Path, label: &str| { let mut list = args(["-map", label, "-map", if label == "[clean]" { "[a1]" } else { "[a2]" }]); list.extend(coder.clone()); list.extend(args(["-pix_fmt", "yuv420p", "-r", "30", "-g", "30", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart", &path(target)])); list };
        list.extend(video(out.clean, "[clean]"));
        if let Some((target, _, _)) = out.captioned { list.extend(video(target, "[done]")); }
        self.run(&list, Duration::from_secs(900)).await?;
        self.run(&args(["-ss", "0.6", "-i", &path(out.clean), "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "3", &path(out.poster)]), Duration::from_secs(60)).await?;
        Ok(())
    }
}

fn graph(cuts: &[Cut], sound: bool, captions: Option<(&Path, &Path)>) -> String {
    let mut chains = Vec::new();
    for (i, cut) in cuts.iter().enumerate() {
        // Two cuts from the same shot would jump. A small push-in makes the join look meant.
        let near = i > 0 && (cut.source.start - cuts[i - 1].source.end).abs() < 20.0;
        let zoom = if near && i % 2 == 1 { 1.09 } else { 1.0 };
        let length = cut.source.end - cut.source.start;
        chains.push(format!("[{i}:v]crop=w='min(iw,ih*9/16)/{zoom}':h='min(ih,iw*16/9)/{zoom}':x='clip(iw*{:.3}-ow/2,0,iw-ow)':y='(ih-oh)/2',scale={WIDE}:{TALL}:flags=lanczos,setsar=1,fps=30,setpts=PTS-STARTPTS[v{i}]", cut.focus));
        let source = if sound { format!("[{i}:a]aresample=48000,aformat=channel_layouts=stereo") } else { format!("anullsrc=r=48000:cl=stereo,atrim=0:{length:.3}") };
        // A few milliseconds of fade, or every join would click.
        chains.push(format!("{source},apad,atrim=0:{length:.3},afade=t=in:d=0.012,afade=t=out:st={:.3}:d=0.02,asetpts=PTS-STARTPTS[s{i}]", (length - 0.02).max(0.0)));
    }
    let joined: String = (0..cuts.len()).map(|i| format!("[v{i}][s{i}]")).collect();
    chains.push(format!("{joined}concat=n={}:v=1:a=1[video][voice]", cuts.len()));
    let level = "loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000";
    match captions {
        Some((ass, fonts)) => {
            chains.push(format!("[voice]{level},asplit=2[a1][a2]"));
            chains.push("[video]split=2[clean][under]".to_owned());
            chains.push(format!("[under]ass=filename='{}':fontsdir='{}'[done]", escape(ass), escape(fonts)));
        }
        None => { chains.push(format!("[voice]{level}[a1]")); chains.push("[video]null[clean]".to_owned()); }
    }
    chains.join(";")
}

/// A file path as a quoted FFmpeg filter value. Colons and quotes would end it early.
fn escape(file: &Path) -> String { path(file).replace('\\', "/").replace(':', "\\:").replace('\'', "'\\\\\\''") }
fn path(file: &Path) -> String { file.to_string_lossy().into_owned() }
fn args<const N: usize>(list: [&str; N]) -> Vec<String> { list.map(str::to_owned).to_vec() }

fn parse_probe(log: &str) -> Option<Probe> {
    let clock = log.split("Duration: ").nth(1)?.split(',').next()?.trim();
    let mut parts = clock.split(':').map(|part| part.parse::<f64>().ok());
    let duration = parts.next()?? * 3600.0 + parts.next()?? * 60.0 + parts.next()??;
    // Only the input's own streams, not the null output's.
    let input = log.split("Output #0").next()?;
    let line = input.lines().find(|line| line.contains(" Video: ") && !line.contains("attached pic"))?;
    let (width, height) = line.split([' ', ',']).find_map(|token| { let (w, h) = token.split_once('x')?; Some((w.parse().ok().filter(|w: &u32| *w >= 16)?, h.parse().ok()?)) })?;
    let turned = input.contains("rotation of -90") || input.contains("rotation of 90");
    let (width, height) = if turned { (height, width) } else { (width, height) };
    Some(Probe { duration, width, height, sound: input.contains(" Audio: ") })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::Span;

    #[test]
    fn reads_length_size_and_sound_from_the_log() {
        let log = "  Duration: 00:14:20.53, start: 0.000000, bitrate: 2113 kb/s\n  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(progressive), 1920x1080 [SAR 1:1 DAR 16:9], 30 fps\n  Stream #0:1: Audio: aac\nOutput #0, null\n Stream #0:0: Video: wrapped_avframe, 640x360";
        assert_eq!(parse_probe(log), Some(Probe { duration: 860.53, width: 1920, height: 1080, sound: true }));
        assert_eq!(parse_probe("Invalid data found"), None);
    }

    #[test]
    fn a_phone_video_filmed_upright_is_upright() {
        let log = "Duration: 00:00:10.00, start: 0\n Stream #0:0: Video: hevc, yuv420p, 1920x1080, 30 fps\n displaymatrix: rotation of -90.00 degrees\nOutput #0";
        assert_eq!(parse_probe(log).map(|p| (p.width, p.height, p.sound)), Some((1080, 1920, false)));
    }

    fn cut(start: f64, end: f64) -> Cut { Cut { moment_id: "m".into(), start: 0.0, end: end - start, words: vec![], source: Span { start, end }, focus: 0.3 } }

    #[test]
    fn a_jump_inside_one_shot_gets_a_push_in_and_distant_cuts_do_not() {
        assert!(graph(&[cut(10.0, 14.0), cut(16.0, 19.0)], true, None).contains("/1.09"));
        assert!(!graph(&[cut(38.0, 42.0), cut(520.0, 524.0)], true, None).contains("/1.09"));
    }

    #[test]
    fn windows_paths_survive_the_filter_syntax() {
        let text = graph(&[cut(0.0, 1.0)], true, Some((Path::new("C:\\a b\\x.ass"), Path::new("D:\\fonts"))));
        assert!(text.contains("filename='C\\:/a b/x.ass'") && text.contains("fontsdir='D\\:/fonts'"));
    }
}
