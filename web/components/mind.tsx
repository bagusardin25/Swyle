"use client";

import { useEffect, useState } from "react";
import { api, type MindState, SAMPLE } from "@/lib/api";
import { Face } from "./ui";

/** Tells the creator who runs their week, and whether it has heard everything they taught us. Looks again when `rules` changes. */
export function YourMind({ rules }: { rules: number }) {
  const [mind, setMind] = useState<MindState | null>(null);
  useEffect(() => {
    // The sample week has no Mind behind it, so it doesn't pretend to.
    if (SAMPLE) return;
    let gone = false;
    api.mind().then((now) => { if (!gone) setMind(now); }).catch(() => {});
    return () => { gone = true; };
  }, [rules]);
  if (!mind) return null;
  const name = mind.name || "Your Mind", things = (count: number) => `${count} ${count === 1 ? "thing" : "things"}`;
  const state = !mind.on ? "No Mind is connected, so every week is planned from the video and your rules alone."
    : mind.trouble ? `${mind.trouble}. Your rules still work, and it hears the rest when it’s back.`
    : !mind.awake ? "It’s switched off. Turn it on at hellominds.ai and it picks up where it left off."
    : mind.waiting ? `${things(mind.waiting)} still on the way to it.` : "It’s up to date.";
  return (
    <section aria-labelledby="mind" className="flex flex-wrap items-center gap-5 bg-idris px-4 py-6 text-paper sm:px-8 on-dark">
      <Face id="idris" size={64} />
      <div className="min-w-[15rem] flex-1"><h2 id="mind" className="title text-3xl">{mind.on ? `${name} plans your week` : "Nobody here knows you yet"}</h2><p className="text-lg">{state}</p></div>
      {mind.on && <dl className="flex gap-8"><div><dt>Learned about you</dt><dd className="title text-3xl">{mind.known}</dd></div>{mind.cognition !== null && <div><dt>Cognition left</dt><dd className="title text-3xl">{Math.floor(mind.cognition).toLocaleString("en")}</dd></div>}</dl>}
    </section>
  );
}
