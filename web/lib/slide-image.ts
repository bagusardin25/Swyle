import type { Slide } from "./types";

const W = 1080, H = 1350;

function wrap(ctx: CanvasRenderingContext2D, text: string, room: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > room) { lines.push(line); line = word; } else line = next;
  }
  return line ? [...lines, line] : lines;
}

/** Draws a slide exactly as it looks in the app, ready to upload. */
export async function slideImage(slide: Slide): Promise<Blob> {
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = canvas.getContext("2d")!;
  const css = getComputedStyle(document.documentElement);
  const display = css.getPropertyValue("--font-anybody"), body = css.getPropertyValue("--font-onest");
  await Promise.all([document.fonts.load(`900 130px ${display}`), document.fonts.load(`600 52px ${body}`)]);
  ctx.fillStyle = "#17121c"; ctx.fillRect(0, 0, W, H);
  if (slide.image) {
    const image = new Image(); image.src = slide.image; await image.decode();
    const scale = Math.max(W / image.width, H / image.height), w = image.width * scale, h = image.height * scale;
    ctx.drawImage(image, (W - w) / 2, (H - h) * 0.6, w, h);
  }
  if (slide.image) {
    // The same shade the app shows, so the words read over a bright shop or a face.
    ctx.font = `900 condensed ${W * 0.12}px ${display}`;
    const heads = wrap(ctx, slide.heading.toUpperCase(), W * 0.86).length;
    ctx.font = `600 ${W * 0.048}px ${body}`;
    const deep = W * (0.07 + 0.1 + heads * 0.108 + wrap(ctx, slide.body, W * 0.8).length * 0.066 + 0.24);
    const shade = ctx.createLinearGradient(0, 0, 0, deep);
    shade.addColorStop(0, "rgb(23 18 28 / 0.86)"); shade.addColorStop(0.55, "rgb(23 18 28 / 0.72)"); shade.addColorStop(1, "rgb(23 18 28 / 0)");
    ctx.fillStyle = shade; ctx.fillRect(0, 0, W, Math.min(H, deep));
  }
  ctx.fillStyle = "#fffdf7"; ctx.shadowColor = "rgb(0 0 0 / 0.5)"; ctx.shadowBlur = 48; ctx.shadowOffsetY = 5; ctx.textBaseline = "alphabetic";
  const edge = W * 0.07;
  if ("fontStretch" in ctx) ctx.fontStretch = "condensed";
  ctx.font = `900 condensed ${W * 0.12}px ${display}`;
  let y = edge + W * 0.1;
  for (const line of wrap(ctx, slide.heading.toUpperCase(), W - edge * 2)) { ctx.fillText(line, edge, y); y += W * 0.108; }
  if ("fontStretch" in ctx) ctx.fontStretch = "normal";
  ctx.font = `600 ${W * 0.048}px ${body}`;
  y += W * 0.005;
  for (const line of wrap(ctx, slide.body, W * 0.8)) { ctx.fillText(line, edge, y); y += W * 0.066; }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The slide couldn’t be drawn"))), "image/png"));
}
