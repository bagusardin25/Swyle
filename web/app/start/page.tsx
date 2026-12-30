"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Connect } from "@/components/connect";
import { Drop } from "@/components/drop";
import { Figures } from "@/components/figures";
import { Portrait } from "@/components/portrait";
import { Wordmark } from "@/components/shell";
import { SAMPLE } from "@/lib/api";
import { useStore } from "@/lib/store";
import { PLATFORM, TEAM } from "@/lib/team";
import type { Account, TeammateId } from "@/lib/types";

type Step = { id: "accounts" | "you" | "video"; title: string; text: string; bg: string; who: TeammateId };
const ALL: Step[] = [
  { id: "accounts", title: "Where do you post?", text: "Pick the accounts we may learn from. You can skip this and do it later.", bg: "#ffc91f", who: "nadia" },
  { id: "you", title: "Is this you?", text: "We read your old posts and wrote down how you sound. Cross out what’s wrong.", bg: "#ff7ab8", who: "mara" },
  { id: "video", title: "Now, one video", text: "Then close the laptop if you like. We’ll have a week ready.", bg: "#9fe0d6", who: "juno" },
];
// We can't say how someone sounds before we've heard them, so a real start skips that page.
const STEPS = SAMPLE ? ALL : ALL.filter((step) => step.id !== "you");

export default function StartPage() {
  const { accounts, status, reload } = useStore();
  const [step, setStep] = useState(0);
  const [connecting, setConnecting] = useState<Account | null>(null);
  const now = STEPS[step];
  const go = (next: number) => { setStep(next); window.scrollTo({ top: 0 }); };
  return (
    <main className="min-h-dvh overflow-x-clip transition-[background-color] duration-300" style={{ background: now.bg }}>
      <header className="flex h-16 items-center justify-between px-4 sm:px-8"><Wordmark /><Link href="/studio" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Skip setup</Link></header>
      <div className="mx-auto grid max-w-[88rem] gap-x-12 px-4 pb-16 sm:px-8 lg:grid-cols-[1fr_1.15fr]">
        <div className="lg:sticky lg:top-6 lg:self-start"><p className="pt-6 font-bold">Step {step + 1} of {STEPS.length}</p><h1 key={step} className="rise poster mt-2 text-[clamp(3.4rem,7.4vw,7rem)]">{now.title}</h1><p className="mt-4 max-w-md text-xl font-semibold">{now.text}</p><Figures ids={STEPS.map((item) => item.who)} active={now.who} bleed={160} label={`${TEAM[now.who].name}, ${TEAM[now.who].role}`} className="h-[14rem] lg:h-[23rem]" /></div>
        <div className="rise pt-4 lg:pt-10" key={`panel-${step}`}>
          {now.id === "accounts" && (status === "error" ? <div role="alert" className="rounded-[28px] bg-paper p-7"><p className="text-lg font-semibold">Your accounts didn’t load.</p><button className="btn btn-ink mt-4" onClick={reload}>Load them again</button></div> : status === "loading" ? <p role="status" className="rounded-[28px] bg-paper p-7 text-lg">Getting your accounts</p> : (
            <ul className="overflow-hidden rounded-[28px]">{accounts.map((account) => { const mate = TEAM[PLATFORM[account.platform].expert], on = account.state === "connected"; return <li key={account.id} style={{ background: mate.color, color: mate.on }} className="flex items-center gap-4 px-5 py-4 sm:px-7 sm:py-5"><div className="flex-1"><p className="title text-3xl">{PLATFORM[account.platform].name}</p><p>{on ? account.handle : account.state === "expired" ? "Signed out a while ago" : "Not connected"}</p></div>{on ? <span className="flex items-center gap-1.5 font-bold"><Check strokeWidth={3} size={20} />Connected</span> : <button className="btn btn-paper" onClick={() => setConnecting(account)}>{account.state === "expired" ? "Sign in" : "Connect"}</button>}</li>; })}</ul>
          ))}
          {now.id === "you" && <Portrait />}
          {now.id === "video" && <Drop />}
          <div className="mt-7 flex gap-3">{step > 0 && <button className="btn btn-line min-h-13" onClick={() => go(step - 1)}>Back</button>}{step < STEPS.length - 1 && <button className="btn btn-ink min-h-13 flex-1 text-lg" onClick={() => go(step + 1)}>{step === 0 ? "That’s where I am" : "Yes, that’s me"}</button>}</div>
        </div>
      </div>
      <Connect account={connecting} onClose={() => setConnecting(null)} />
    </main>
  );
}
