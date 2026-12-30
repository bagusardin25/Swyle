"use client";

import { clock } from "@/lib/cuts";
import { momentOf, useStore } from "@/lib/store";
import { Dialog } from "./ui";

/** Plays the exact moment in the creator's own video that a decision came from. */
export function SourceDialog({ momentId, onClose }: { momentId: string | null; onClose: () => void }) {
  const moment = momentOf(useStore().moments, momentId);
  return (
    <Dialog open={Boolean(moment)} onClose={onClose} title={moment?.title ?? ""} wide>
      {moment && (
        <>
          <video src={moment.clip} poster={moment.still} controls autoPlay playsInline className="aspect-video w-full rounded-2xl bg-ink" />
          <p className="mt-4 text-xl">“{moment.said}”</p>
          <p className="mt-1 text-soft">{clock(moment.at)} in your video. {moment.shows && `${moment.shows.replace(/\.$/, "")}.`}</p>
        </>
      )}
    </Dialog>
  );
}
