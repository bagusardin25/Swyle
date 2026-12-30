"use client";

import { Check, Copy, Download, ExternalLink, Send } from "lucide-react";
import Link from "next/link";
import qrcode from "qrcode-generator";
import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/shell";
import { Stage } from "@/components/stage";
import { Face } from "@/components/ui";
import { api, SAMPLE, why } from "@/lib/api";
import { slideImage } from "@/lib/slide-image";
import { accountFor, stateOf, useStore } from "@/lib/store";
import { PLATFORM, TEAM } from "@/lib/team";
import type { Piece, Platform } from "@/lib/types";

const OPEN: Partial<Record<Platform, string>> = { tiktok: "https://www.tiktok.com/upload", instagram: "https://www.instagram.com/", shorts: "https://studio.youtube.com/", youtube: "https://studio.youtube.com/", linkedin: "https://www.linkedin.com/feed/", x: "https://x.com/compose/post" };

export default function KitPage() {
  return <Shell><Kit /></Shell>;
}

function OnPhone() {
  const [url, setUrl] = useState("");
  useEffect(() => setUrl(window.location.href), []);
  const code = useMemo(() => { if (!url) return ""; const qr = qrcode(0, "M"); qr.addData(url); qr.make(); return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }, [url]);
  const local = /localhost|127\.0\.0\.1/.test(url);
  return <div className="hidden items-center gap-5 lg:flex"><div className="size-32 rounded-2xl bg-paper p-3 [&_svg]:size-full" role="img" aria-label="Code that opens this kit on your phone" dangerouslySetInnerHTML={{ __html: code }} /><p className="max-w-[13rem] font-semibold">{local ? "Once this is online, scan to open the kit on your phone." : "Scan to open the kit on your phone. Your posts are easier to upload from there."}</p></div>;
}

function Card({ piece }: { piece: Piece }) {
  const store = useStore();
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const mate = TEAM[piece.expert], account = accountFor(store.accounts, piece.platform);
  const posted = store.posted.includes(piece.id), sent = stateOf(store, piece.id) === "sent";
  const words = piece.kind === "text" ? piece.posts.join("\n\n") : piece.caption;
  const text = [words, piece.hashtags.join(" ")].filter(Boolean).join("\n\n");
  const struck = useMemo(() => new Set(store.strikes[piece.id]), [store.strikes, piece.id]);
  const copy = async () => { try { await navigator.clipboard.writeText(text); store.say(piece.kind === "text" ? "Text copied." : "Caption copied."); } catch { store.say("Your browser blocked copying. Select the text and copy it by hand."); } };
  const send = async () => { setSending(true); try { await api.send(piece.id, account!.id); store.set((old) => ({ review: { ...old.review, [piece.id]: "sent" } })); store.say(SAMPLE ? "Marked as sent. This is a sample, so nothing really went out." : `Sent to ${account!.handle}.`); } catch (error) { store.say(why(error, `${PLATFORM[piece.platform].name} didn’t take it. Nothing was posted; try again.`)); } setSending(false); };
  const mark = () => store.mark(piece.id, !posted);
  const count = piece.kind === "video" ? 1 : piece.kind === "slides" ? piece.slides.length : 0;
  const download = (href: string, name: string) => { const link = document.createElement("a"); link.href = href; link.download = name.toLowerCase(); link.click(); };
  // Both ask the server, so what lands on the phone is what was approved, with every word they cut left out.
  const saveReal = async () => {
    setSaving(true);
    try {
      await store.settle(piece.id);
      if (piece.kind === "video") download((await api.file(piece.id)).file, `${piece.day}-${piece.platform}.mp4`);
      if (piece.kind === "slides") {
        const now = (await api.piece(piece.id)).piece;
        for (const [index, slide] of (now.kind === "slides" ? now.slides : []).entries()) { if (slide.file) download(slide.file, `${piece.day}-slide-${index + 1}.png`); await new Promise((resolve) => setTimeout(resolve, 350)); }
        store.say(`${count} slides saved.`);
      }
    } catch (error) { store.say(why(error, "That didn’t save. Try once more.")); }
    setSaving(false);
  };
  const save = async () => {
    if (!SAMPLE) return saveReal();
    if (piece.kind === "video") download(piece.file, `${piece.day}-${piece.id}.mp4`);
    if (piece.kind === "slides") try {
      for (const [index, slide] of piece.slides.entries()) { const url = URL.createObjectURL(await slideImage(slide)); download(url, `${piece.day}-slide-${index + 1}.png`); await new Promise((resolve) => setTimeout(resolve, 250)); URL.revokeObjectURL(url); }
      store.say(`${count} slides saved.`);
    } catch { store.say("The slides didn’t save. Try once more."); }
  };
  return (
    <li className="grid overflow-hidden rounded-[28px] sm:grid-cols-[minmax(0,17rem)_1fr]" style={{ background: mate.stage, color: mate.onStage }}>
      {piece.kind !== "text" && <div className="grid place-items-center p-5 pb-0 sm:p-5"><div className="w-full max-w-[14rem] sm:max-w-none"><Stage piece={piece} struck={struck} showFirst={false} /></div></div>}
      <div className={`flex flex-col p-5 sm:p-7 ${piece.kind === "text" ? "sm:col-span-2" : ""}`}>
        <p className="flex items-center justify-between gap-3"><span className="poster text-4xl">{piece.day}</span>{(posted || sent) && <span className="flex items-center gap-1.5 rounded-full bg-paper px-3 py-1.5 font-semibold text-vera"><Check size={17} strokeWidth={3} />{posted ? "Posted" : "Sent"}</span>}</p>
        <h2 className="title mt-1 text-3xl">{piece.title}</h2><p className="font-semibold">{PLATFORM[piece.platform].name}, {piece.time}</p>
        <p className="mt-4 max-h-44 overflow-y-auto whitespace-pre-line text-lg" tabIndex={0} aria-label="Text to post">{text}</p>
        {SAMPLE && struck.size > 0 && piece.kind === "video" && <p className="mt-3 text-sm font-semibold">You cut words from this one. It plays right here, but this preview can’t re-cut the saved file, so it still has them.</p>}
        <div className="mt-auto flex flex-wrap gap-2 pt-6 [&>*]:whitespace-nowrap">
          {text && <button className="btn btn-paper" onClick={copy}><Copy size={18} />Copy {piece.kind === "text" ? "text" : "caption"}</button>}
          {count > 0 && <button className="btn btn-paper" onClick={save} disabled={saving}><Download size={18} />{saving ? "Getting it ready" : `Save ${piece.kind === "video" ? "video" : `${count} slides`}`}</button>}
          {account?.send && account.state === "connected" && !sent && !posted && <button className="btn btn-ink" onClick={send} disabled={sending}><Send size={18} />{sending ? "Sending" : piece.platform === "tiktok" ? "Send as draft" : "Schedule it"}</button>}
          {OPEN[piece.platform] && <a className="btn btn-line" href={OPEN[piece.platform]} target="_blank" rel="noreferrer"><ExternalLink size={18} />Open {PLATFORM[piece.platform].name.replace(" Shorts", "")}</a>}
          <button className="btn btn-line" aria-pressed={posted} onClick={mark}>{posted ? "Not posted after all" : "I posted it"}</button>
        </div>
      </div>
    </li>
  );
}

function Kit() {
  const store = useStore();
  const ready = store.pieces.filter((piece) => stateOf(store, piece.id) !== "waiting");
  const waiting = store.pieces.length - ready.length;
  return (
    <>
      <section className="on-dark flex flex-wrap items-center justify-between gap-6 bg-idris px-4 py-8 text-paper sm:px-8 sm:py-10"><div><h1 className="poster text-[clamp(3.2rem,8vw,7.5rem)]">Post kit</h1><p className="mt-2 max-w-md text-xl">{ready.length ? "Copy, save, post. You stay in the app you know." : "Approved posts wait for you here."}</p></div>{ready.length > 0 && <OnPhone />}</section>
      <div className="px-4 py-8 sm:px-8 sm:py-10">
        {waiting > 0 && ready.length > 0 && <p className="mb-6 text-lg"><strong>{waiting} still {waiting === 1 ? "needs" : "need"} your yes.</strong> <Link className="font-semibold underline underline-offset-4" href="/week">Review {waiting === 1 ? "it" : "them"}</Link></p>}
        {ready.length === 0 ? <div className="mx-auto max-w-md py-10 text-center"><Face id="idris" size={96} className="mx-auto" /><h2 className="title mt-5 text-4xl">Nothing goes out without your yes</h2><Link href="/week" className="btn btn-ink mt-6 min-h-13 text-lg">Review the week</Link></div> : <ul className="grid gap-5 xl:grid-cols-2">{ready.map((piece) => <Card key={piece.id} piece={piece} />)}</ul>}
      </div>
    </>
  );
}
