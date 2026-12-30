"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Connect } from "@/components/connect";
import { Shell } from "@/components/shell";
import { Dialog, Face, STATUS, Switch } from "@/components/ui";
import { api, SAMPLE, why } from "@/lib/api";
import { useStore } from "@/lib/store";
import { PLATFORM, TEAM } from "@/lib/team";
import type { Account, PatternStatus } from "@/lib/types";

const ORDER: PatternStatus[] = ["proven", "testing", "platform", "dropped"];

export default function AccountsPage() {
  return <Shell><Accounts /></Shell>;
}

function Accounts() {
  const { accounts, set, say } = useStore();
  const [chosen, setChosen] = useState(accounts[0]?.id);
  const [connecting, setConnecting] = useState<Account | null>(null);
  const [leaving, setLeaving] = useState(false);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const account = accounts.find((item) => item.id === chosen) ?? accounts[0];
  if (!account) return null;
  const expert = TEAM[PLATFORM[account.platform].expert];
  const patch = (change: Partial<Account>) => { set((old) => ({ accounts: old.accounts.map((item) => (item.id === account.id ? { ...item, ...change } : item)) })); clearTimeout(typing.current); typing.current = setTimeout(() => { api.updateAccount(account.id, change).catch((error) => say(why(error, "That didn’t reach the server. Try again in a moment."))); }, "goal" in change ? 600 : 0); };
  const leave = (memory: "keep" | "forget") => {
    const before = accounts;
    set({ accounts: accounts.map((item) => (item.id === account.id ? { ...item, state: "available", learn: false, send: false, ...(memory === "forget" ? { patterns: [], audience: "", goal: "", handle: "" } : {}) } : item)) });
    api.disconnect(account.id, memory).then(({ mind }) => say(memory === "keep" ? "Disconnected. We’ll remember what we learned." : mind ? "Disconnected. It’s gone here, and we’re telling your Mind to forget it too." : "Disconnected, and everything we learned there is gone.")).catch(() => { set({ accounts: before }); say("It’s still connected. The server didn’t answer."); });
    setLeaving(false);
  };
  const forget = (id: string) => { const before = account.patterns, put = (patterns: Account["patterns"]) => set((old) => ({ accounts: old.accounts.map((item) => (item.id === account.id ? { ...item, patterns } : item)) }));
    put(before.filter((pattern) => pattern.id !== id));
    if (SAMPLE) { say("Forgotten on this account.", () => put(before)); return; }
    api.forgetPattern(account.id, id).then(() => say("Forgotten on this account.")).catch((error) => { put(before); say(why(error, "That didn’t reach the server. We still remember it.")); });
  };

  return (
    <>
      <h1 className="sr-only">Accounts</h1>
      <div className="flex shrink-0 overflow-x-auto border-b-2 border-ink [scrollbar-width:none]" role="group" aria-label="Your accounts">
        {accounts.map((item) => { const mate = TEAM[PLATFORM[item.platform].expert], on = item.id === account.id, off = item.state === "available"; return (
          <button key={item.id} aria-current={on} onClick={() => setChosen(item.id)} style={off ? undefined : { background: mate.color, color: mate.on }} className={`relative flex h-[5.5rem] min-w-[8.75rem] basis-0 flex-col justify-between px-4 py-3 text-left transition-[flex-grow] duration-300 focus-visible:-outline-offset-4 ${on ? "grow-[1.8]" : "grow"} ${off ? "bg-fog" : ""}`}>
            <span className="title text-2xl">{PLATFORM[item.platform].name}</span><span className="flex items-center gap-1 truncate text-sm font-semibold">{off ? <><Plus size={15} />Not connected</> : item.state === "expired" ? "Sign in again" : item.handle}</span>{on && <span className="absolute inset-x-0 bottom-0 h-1.5 bg-ink" />}
          </button>); })}
      </div>

      {account.state !== "connected" && (
        <section className={`flex flex-wrap items-center gap-5 px-4 py-6 sm:px-8 ${account.state === "expired" ? "bg-sam" : "bg-fog"}`}><Face id={expert.id} size={64} /><div className="min-w-[15rem] flex-1"><h2 className="title text-3xl">{account.state === "expired" ? `${PLATFORM[account.platform].name} signed us out` : account.patterns.length ? `${PLATFORM[account.platform].name} is disconnected` : `${expert.name} hasn’t met your ${PLATFORM[account.platform].name} yet`}</h2><p className="text-lg">{account.state === "expired" ? "We still remember everything below, but we can’t see new posts." : account.patterns.length ? "What we learned is kept for when you come back." : "It won’t start from zero. It borrows your House Style and what the platform says."}</p></div><button className="btn btn-ink" onClick={() => setConnecting(account)}>{account.state === "expired" ? "Sign in again" : "Connect"}</button></section>
      )}

      {(account.state !== "available" || account.patterns.length > 0) && (
        <div className="grid gap-x-14 gap-y-10 px-4 py-10 sm:px-8 lg:grid-cols-[1.5fr_1fr]">
          <section aria-labelledby="learned">
            <div className="flex items-start gap-5"><Face id={expert.id} size={84} className="hidden sm:block" /><div><h2 id="learned" className="title text-[clamp(1.75rem,3.2vw,3rem)]">{account.audience || "Nothing learned yet"}</h2><p className="mt-2 text-soft">{expert.name}, about the people on {account.handle || PLATFORM[account.platform].name}</p></div></div>
            {ORDER.map((status) => { const list = account.patterns.filter((pattern) => pattern.status === status); return list.length > 0 && (
              <div key={status} className="mt-9"><h3 className="flex flex-wrap items-center gap-x-2 text-lg font-bold"><span className="size-3.5 shrink-0 rounded-full ring-1 ring-ink/25" style={{ background: STATUS[status].dot }} />{STATUS[status].name}<span className="font-normal text-soft">{STATUS[status].about}</span></h3>
                <ul className="mt-2 divide-y-2 divide-fog">{list.map((pattern) => <li key={pattern.id} className="flex flex-wrap items-center justify-between gap-x-6 py-3"><div className="min-w-[14rem] flex-1"><p className={`text-xl font-semibold ${status === "dropped" ? "text-soft line-through" : ""}`}>{pattern.text}</p><p className="text-soft">{pattern.evidence}</p></div>{status !== "platform" && <button onClick={() => forget(pattern.id)} className="min-h-11 font-semibold underline underline-offset-4">Forget this</button>}</li>)}</ul></div>); })}
          </section>
          {account.state !== "available" && (
            <section aria-labelledby="settings" className="self-start rounded-[24px] bg-fog p-5 sm:p-7">
              <h2 id="settings" className="title text-3xl">What we may do here</h2>
              <label className="mt-4 block font-semibold">This account is for<input className="field mt-2 font-normal" value={account.goal} onChange={(event) => patch({ goal: event.target.value })} /></label>
              <div className="mt-3 divide-y-2 divide-line"><Switch on={account.learn} onChange={(learn) => patch({ learn })} label="Learn from it" help="Read your posts and how people react." disabled={account.state === "expired"} /><Switch on={account.send} onChange={(send) => patch({ send })} label="Send to it" help="Only posts you approved, only when you press send." disabled={account.state === "expired"} /></div>
              <p className="mt-3"><strong>What {PLATFORM[account.platform].name} shows us:</strong> {account.reads}</p>
              <button onClick={() => setLeaving(true)} className="mt-4 min-h-11 font-semibold underline underline-offset-4">Disconnect {PLATFORM[account.platform].name}</button>
            </section>
          )}
        </div>
      )}
      <Connect account={connecting} onClose={() => setConnecting(null)} />
      <Dialog open={leaving} onClose={() => setLeaving(false)} title={`Disconnect ${PLATFORM[account.platform].name}?`}>
        <p className="text-lg">We stop reading and sending right away. What about the {account.patterns.length} things we learned there?</p>
        <div className="mt-6 grid gap-3"><button className="btn btn-ink min-h-13" onClick={() => leave("keep")}>Disconnect, keep what you learned</button><button className="btn min-h-13 bg-idris text-paper hover:bg-[#b9241c]" onClick={() => leave("forget")}>Disconnect and forget this account</button><button className="btn" onClick={() => setLeaving(false)}>Stay connected</button></div>
      </Dialog>
    </>
  );
}
