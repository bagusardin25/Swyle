"use client";

import { Film, Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type DragEvent, type FormEvent, useRef, useState } from "react";
import { api, SAMPLE, why } from "@/lib/api";
import { clock } from "@/lib/cuts";
import { VIDEO } from "@/lib/sample";
import { useStore } from "@/lib/store";

/** One place to put a video. Links only show in the sample until the server can follow them. */
export function Drop() {
  const router = useRouter();
  const { set, refresh } = useStore();
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [share, setShare] = useState(0);

  const take = (next?: File) => {
    if (!next) return;
    if (!next.type.startsWith("video/") && !/\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(next.name)) { setProblem(`${next.name} isn’t a video. Try an MP4 or MOV.`); return; }
    setProblem(""); setLink(""); setFile(next);
  };
  const drop = (event: DragEvent) => { event.preventDefault(); setOver(false); take(event.dataTransfer.files[0]); };
  const begin = async (video: File | "sample") => {
    setBusy(true); setProblem(""); setShare(0);
    try { await api.upload(video, note, setShare); if (SAMPLE) set({ run: "running", runAt: 0, answered: [] }); else await refresh(); router.push("/room"); }
    catch (error) { setProblem(why(error, "The upload stopped. Your video is fine; try once more.")); setBusy(false); }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!SAMPLE) { if (file) void begin(file); else setProblem("Add a video file first."); return; }
    if (!file && !/^https?:\/\/\S+\.\S+/.test(link)) setProblem("Add a video file, or paste a full link that starts with https://");
  };
  const own = Boolean(file) || /^https?:\/\/\S+\.\S+/.test(link);

  return (
    <form onSubmit={submit} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop} className={`rounded-[28px] bg-paper p-5 text-ink ring-ink transition-shadow sm:p-7 ${over ? "ring-8" : "ring-0"}`}>
      <input ref={picker} type="file" accept="video/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => take(event.target.files?.[0])} />
      <button type="button" onClick={() => picker.current?.click()} className="flex min-h-28 w-full items-center gap-4 rounded-[20px] border-[3px] border-dashed border-ink px-5 text-left hover:bg-sam"><Film size={36} className="shrink-0" /><span><span className="title block text-2xl">{file ? file.name : over ? "Let go" : "Drop your video here"}</span><span>{file ? `${(file.size / 1_048_576).toFixed(0)} MB. Choose another` : "Or choose a file. Long is fine."}</span></span></button>
      {SAMPLE && <label className="relative mt-3 block"><span className="sr-only">Link to your video</span><Link2 className="absolute left-4 top-1/2 -translate-y-1/2" size={20} /><input className="field pl-12" inputMode="url" placeholder="Paste a link instead" value={link} onChange={(event) => { setLink(event.target.value); setFile(null); setProblem(""); }} /></label>}
      <label className="mt-4 block font-semibold">Anything we should know? <span className="font-normal text-soft">Optional</span><input className="field mt-2 font-normal" placeholder="My class opens on Friday" value={note} onChange={(event) => setNote(event.target.value)} /></label>
      {problem && <p role="alert" className="mt-4 rounded-2xl bg-[#ffd5cf] p-4 font-semibold">{problem}</p>}
      {SAMPLE && own ? (
        <div role="status" className="mt-4 rounded-2xl bg-sam p-4"><p className="font-semibold">This preview can’t cut your own video yet, so it stays on your computer.</p><p>Watch the team make the sample week in the meantime.</p></div>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-3">
        {!SAMPLE && <button className="btn btn-ink min-h-13 flex-1 text-lg" disabled={busy}>{!busy ? "Make my week" : share < 1 ? `Sending your video, ${Math.round(share * 100)}%` : "Waking the team"}</button>}
        {SAMPLE && <button type="button" className="btn btn-ink min-h-13 flex-1 text-lg" disabled={busy} onClick={() => begin("sample")}>{busy ? "Waking the team" : `Use the sample video, ${clock(VIDEO.length)}`}</button>}
      </div>
    </form>
  );
}
