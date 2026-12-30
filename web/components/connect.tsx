"use client";

import { useState } from "react";
import { api, SAMPLE, why } from "@/lib/api";
import { useStore } from "@/lib/store";
import { PLATFORM } from "@/lib/team";
import type { Account } from "@/lib/types";
import { Dialog } from "./ui";

/** Connecting always goes through the platform's own sign-in. Swyle never sees a password. */
export function Connect({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const { set, say } = useStore();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (!account) return null;
  const name = PLATFORM[account.platform].name;
  const again = account.state === "expired";
  const go = async () => {
    setBusy(true); setProblem("");
    try {
      const { url } = await api.connect(account.id);
      if (url) { window.location.assign(url); return; }
      set((old) => ({ accounts: old.accounts.map((item) => (item.id === account.id ? { ...item, state: "connected", learn: true, handle: item.handle || "@rani.makes", goal: item.goal || "Tell us who this one is for", audience: item.audience || "Nothing yet. It starts from your House Style and what the platform says, then learns from your posts." } : item)) }));
      say(`${name} is connected.`); onClose();
    } catch (error) { setProblem(why(error, `${name} didn’t answer. Try again in a minute.`)); }
    setBusy(false);
  };
  return (
    <Dialog open onClose={onClose} title={again ? `Sign in to ${name} again` : `Connect ${name}`}>
      <p className="text-lg">{again ? `${name} ends access after a while. Everything we learned is still here.` : `You’ll sign in on ${name}’s own page. We never see your password.`}</p>
      <dl className="mt-5 grid gap-3"><div><dt className="font-bold">We can read</dt><dd>{account.reads}</dd></div><div><dt className="font-bold">We can’t</dt><dd>Post anything you haven’t approved, or read your messages.</dd></div></dl>
      {SAMPLE && <p className="mt-5 rounded-2xl bg-sam p-4 font-semibold">Sample week: no real sign-in happens and nothing leaves this browser.</p>}
      {problem && <p role="alert" className="mt-4 font-semibold text-idris">{problem}</p>}
      <button className="btn btn-ink mt-6 min-h-13 w-full text-lg" disabled={busy} onClick={go}>{busy ? `Waiting for ${name}` : SAMPLE ? "Connect the sample account" : `Go to ${name}`}</button>
    </Dialog>
  );
}
