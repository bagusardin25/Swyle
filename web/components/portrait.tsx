"use client";

import { useEffect, useState } from "react";
import { api, why } from "@/lib/api";
import { useStore } from "@/lib/store";
import { Face } from "./ui";

/** What the team noticed about the creator's voice, each with the line that shows it. */
export function Portrait() {
  const { traits, video, crossOut, set } = useStore();
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const ready = video?.stage === "ready";
  useEffect(() => {
    if (traits || !ready) return;
    let here = true;
    setProblem("");
    api.portrait().then((found) => { if (here) set({ traits: found }); }).catch((error) => { if (here) setProblem(why(error, "We couldn’t reach Odette just now.")); });
    return () => { here = false; };
  }, [traits, ready, attempt, set]);
  if (!traits) return (
    <div className="flex items-center gap-4 border-t-2 border-ink py-5"><Face id="odette" size={56} className={ready && !problem ? "animate-pulse" : ""} />
      <div role="status"><p className="text-xl font-semibold">{problem || (ready ? "Listening for how you talk. Give me a minute." : "I need to hear you first. This fills in once your video is done.")}</p>{problem && <button className="btn btn-ink mt-3" onClick={() => setAttempt(attempt + 1)}>Ask her again</button>}</div></div>
  );
  return (
    <ul className="grid gap-x-10 md:grid-cols-2">
      {traits.map((item) => (
        <li key={item.id} className="flex flex-col border-t-2 border-ink py-5">
          <p className={`title text-2xl ${item.crossed ? "line-through decoration-idris decoration-4 opacity-60" : ""}`}>{item.trait}</p>
          <p className="mt-1">{item.crossed ? "Crossed out. We won’t use it." : item.detail}</p>
          {!item.crossed && <blockquote className="mt-3 text-xl font-semibold">“{item.quote}” <cite className="block text-base font-normal not-italic opacity-75">{item.from}</cite></blockquote>}
          <button onClick={() => crossOut(item.id, !item.crossed)} className="mt-2 min-h-11 self-start font-semibold underline underline-offset-4">{item.crossed ? "Put it back" : "That’s not me"}</button>
        </li>
      ))}
    </ul>
  );
}
