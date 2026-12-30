"use client";

import { X } from "lucide-react";
import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import { TEAM } from "@/lib/team";
import type { PatternStatus, Reason, TeammateId } from "@/lib/types";

const INK = "#17121c";
const PAPER = "#fffdf7";

function Eye({ x, y, r, lid = 0, skin }: { x: number; y: number; r: number; lid?: number; skin: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={PAPER} />
      <circle cx={x + r * 0.12} cy={y + r * 0.1} r={r * 0.55} fill={INK} />
      {lid > 0 && <path d={`M${x - r * 1.15} ${y} A${r * 1.15} ${r * 1.15} 0 0 1 ${x + r * 1.15} ${y} Z`} fill={skin} transform={`translate(0 ${-r * (1 - lid) * 1.1})`} />}
    </g>
  );
}

/** The same characters as the 3D figures, drawn small enough to sit next to a sentence. */
export function Face({ id, size = 40, className = "", awake = false }: { id: TeammateId; size?: number; className?: string; /** Sam only: he gets it. */ awake?: boolean }) {
  const c = TEAM[id].color;
  const eyes = (y = 22, gap = 6.5, r = 5.4, lid = 0, x = 24) => <g className="face-eyes"><Eye x={x - gap} y={y} r={r} lid={lid} skin={c} /><Eye x={x + gap} y={y} r={r} lid={lid} skin={c} /></g>;
  const smile = (x: number, y: number, w = 4) => <path d={`M${x - w} ${y}q${w} ${w * 1.1} ${w * 2} 0`} stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />;
  const grin = (x: number, y: number, w = 5) => <path d={`M${x - w} ${y}h${w * 2}q-.4 ${w * 1.4}-${w} ${w * 1.4}T${x - w} ${y}Z`} fill="#6b1022" />;
  const cheeks = (x: number, y: number, gap: number) => <g fill="#ff4d78" opacity=".6"><ellipse cx={x - gap} cy={y} rx="2.8" ry="2" /><ellipse cx={x + gap} cy={y} rx="2.8" ry="2" /></g>;
  const stripes = (x: number, y: number) => <><rect x={x} y={y} width="38" height="6" rx="2" fill={PAPER} stroke={INK} strokeWidth="1" />{[3, 13, 23].map((at) => <path key={at} d={`M${x + at} ${y + 6}l4-6h5l-4 6Z`} fill={INK} />)}</>;
  const art: Record<TeammateId, ReactNode> = {
    sam: <><path d="M23 5 21 1M25 5l3-4" stroke={INK} strokeWidth="1.8" strokeLinecap="round" /><circle cx="24" cy="25" r="20.5" fill={c} stroke={INK} strokeWidth="1.5" />{awake ? <>{eyes(22, 7.2, 6.4)}{cheeks(24, 31, 13)}{grin(24, 30.5, 5.6)}</> : <>{eyes(23, 7, 6, 0.85)}<path d="M19 35h9" stroke={INK} strokeWidth="2.4" strokeLinecap="round" /></>}</>,
    mara: <><path d="M6 24a18 19 0 0 1 36 0" fill="none" stroke={INK} strokeWidth="3" /><circle cx="24" cy="27" r="18.5" fill={c} /><rect x="1" y="19" width="8" height="15" rx="4" fill="#ff7ab8" /><rect x="39" y="19" width="8" height="15" rx="4" fill="#ff7ab8" />{eyes(23, 7, 5)}<g fill="none" stroke={INK} strokeWidth="2.2"><circle cx="17" cy="23" r="6.5" /><circle cx="31" cy="23" r="6.5" /></g>{cheeks(24, 33, 11)}{smile(24, 34, 3.6)}</>,
    idris: <><g transform="rotate(-13 6 10)">{stripes(5, 3)}</g><rect x="4" y="14" width="40" height="31" rx="8" fill={c} />{stripes(5, 12)}{eyes(27, 8, 5.4, 0.3)}<path d="M12 20l6 2M36 20l-6 2" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />{cheeks(24, 36, 14)}{smile(25, 36.5, 4)}</>,
    juno: <><circle cx="24" cy="26" r="20.5" fill={c} />{eyes(11, 7.5, 7)}<path d="M4 25h40q-1 15-20 15T4 25Z" fill="#6b1022" />{[8, 16, 24, 32].map((x) => <rect key={x} x={x} y="24" width="7" height="6" rx="2.5" fill={PAPER} />)}<rect x="19" y="33" width="11" height="14" rx="1.5" fill={INK} />{[34.5, 41].map((y) => <rect key={y} x="21.5" y={y} width="6" height="4.5" rx="1" fill={PAPER} />)}</>,
    vera: <><rect x="8" y="8" width="30" height="38" rx="15" fill={c} /><path d="M11 13a12 10 0 0 1 24 0Z" fill="#ffc91f" /><path d="M8 13.500h30" stroke={INK} strokeWidth="2.5" strokeLinecap="round" /><g className="face-eyes"><Eye x={16} y={23} r={4.6} skin={c} /><Eye x={30} y={23} r={7} skin={c} /></g><circle cx="30.5" cy="23" r="9.5" fill="none" stroke="#ffc91f" strokeWidth="3" /><path d="M37 30l7 8" stroke={INK} strokeWidth="4" strokeLinecap="round" />{cheeks(21, 33, 8)}{smile(21, 34, 3.4)}</>,
    odette: <><path d="M37 32q9 2 6 9t4 5" stroke={c} strokeWidth="2.6" fill="none" strokeLinecap="round" /><rect x="9" y="8" width="29" height="33" rx="5" fill={c} /><path d="M9 14h29M9 32h29M9 36.500h29" stroke={INK} strokeOpacity=".18" strokeWidth="1.5" /><rect x="4" y="4" width="39" height="7" rx="3.5" fill={PAPER} stroke={INK} strokeWidth="1.2" /><rect x="4" y="38" width="39" height="7" rx="3.5" fill={PAPER} stroke={INK} strokeWidth="1.2" />{eyes(20.5, 6.8, 5.4, 0, 23.5)}{cheeks(23.5, 28, 10.5)}{smile(23.5, 28.5, 3.4)}</>,
    nadia: <><path d="M36 38h11v6H36Z" fill="#ffc91f" stroke={INK} strokeWidth="1" /><path d="M39.500 38v3M43 38v3" stroke={INK} strokeWidth="1.2" /><rect x="17" y="2" width="13" height="8" rx="3" fill="#ffc91f" /><rect x="3" y="6" width="38" height="39" rx="11" fill={c} /><circle cx="22" cy="25.5" r="16" fill="#6f8dff" />{eyes(22, 6.8, 5.4, 0, 22)}<path d="M26 12.500l6-1.5" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />{cheeks(22, 31, 11)}{smile(22, 31.5, 3.6)}</>,
    kiki: <><path d="M14 46q20 0 20-3.500T14 39q20 0 20-4" fill="none" stroke="#ff7ab8" strokeWidth="3" strokeLinecap="round" /><path d="M24 7c-4-3-3-7 0-7s4 4 0 7Z" fill="#ff7ab8" /><path d="M18 8c-5-1-6-5-3-6s5 2 3 6ZM30 8c5-1 6-5 3-6s-5 2-3 6Z" fill="#ffc91f" /><circle cx="24" cy="21" r="16" fill={c} />{eyes(19, 6.6, 5.6)}{cheeks(24, 26, 11)}{grin(24, 26, 4.4)}</>,
    lune: <><path d="M37 6a21 21 0 1 0 0 36q4-4-1-6a13 13 0 0 1 0-24q5-2 1-6Z" fill={c} />{eyes(20, 5, 4.6, 0.45, 15)}{cheeks(15, 27, 8.5)}{smile(15, 27.5, 3)}<path d="M37 17v4" stroke={INK} strokeWidth="1" /><path d="m37 21 1.900 3.700 4.100.6-3 2.900.7 4.100-3.700-1.900-3.700 1.900.7-4.100-3-2.900 4.100-.6Z" fill="#ffc91f" /></>,
    theo: <><path d="M22 12 14 4M26 12l8-8" stroke={INK} strokeWidth="2.2" strokeLinecap="round" /><circle cx="14" cy="4" r="3" fill="#ff7ab8" /><circle cx="34" cy="4" r="3" fill="#ffc91f" /><rect x="2" y="11" width="44" height="33" rx="10" fill={c} /><rect x="6" y="15" width="30" height="25" rx="7" fill="#d8f3ee" />{eyes(24, 5.8, 4.8, 0, 21)}{cheeks(21, 31.5, 9.5)}{smile(21, 32, 3.4)}<circle cx="41" cy="22" r="2.6" fill="#ffc91f" /><circle cx="41" cy="30" r="2" fill={PAPER} /></>,
    priya: <><path d="M17 7q-3-3 0-5M25 7q-3-3 0-5M33 7q-3-3 0-5" stroke={INK} strokeOpacity=".4" strokeWidth="1.8" fill="none" strokeLinecap="round" /><path d="M11 17H6q-4 0-4 8t9 8" fill="none" stroke={c} strokeWidth="4" /><path d="M10 11h33v23q0 12-12 12h-9q-12 0-12-12Z" fill={c} /><ellipse cx="26.5" cy="11.5" rx="15" ry="2.5" fill="#6a3517" />{eyes(24, 7, 5.6, 0, 26.5)}{cheeks(26.5, 33, 11.5)}{smile(26.5, 33.5, 3.8)}</>,
    dex: <><path d="M13 5h22q11 0 11 11v10q0 11-11 11H19L8 45l2-9Q2 34 2 25v-9Q2 5 13 5Z" fill={c} />{eyes(19, 7.4, 5.8)}<path d="M12 10.500l7 .5M37 7.500l-6 3" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />{cheeks(24, 27.5, 13)}{grin(24, 27, 4.6)}</>,
  };
  return <svg viewBox="0 0 48 48" width={size} height={size} className={`face shrink-0 overflow-visible ${className}`} style={{ "--late": `${id.length * 0.37 + id.charCodeAt(0) * 0.11}s` } as CSSProperties} aria-hidden="true">{art[id]}</svg>;
}

export const STATUS: Record<PatternStatus, { name: string; about: string; dot: string }> = {
  platform: { name: "The platform says so", about: "Stated publicly by the platform.", dot: "#17121c" },
  proven: { name: "Proven on your account", about: "It kept happening in your own posts.", dot: "#08794e" },
  testing: { name: "Testing this week", about: "A guess, tried on purpose.", dot: "#ffc91f" },
  dropped: { name: "Dropped", about: "Believed once. Not true for you.", dot: "#b8b1bf" },
};
const REASON: Record<Reason["status"], string> = { platform: STATUS.platform.name, proven: STATUS.proven.name, testing: STATUS.testing.name, dropped: STATUS.dropped.name, style: "Your House Style", source: "From your video" };
const REASON_DOT: Record<Reason["status"], string> = { platform: STATUS.platform.dot, proven: STATUS.proven.dot, testing: STATUS.testing.dot, dropped: STATUS.dropped.dot, style: "#ff7ab8", source: "#6c4df6" };

export function Basis({ status }: { status: Reason["status"] }) {
  return <span className="inline-flex items-center gap-1.5 text-sm text-soft"><span className="size-2.5 rounded-full ring-1 ring-ink/25" style={{ background: REASON_DOT[status] }} />{REASON[status]}</span>;
}

export function Switch({ on, onChange, label, help, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; help: string; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex w-full items-start gap-4 py-3 text-left disabled:opacity-50">
      <span className={`mt-0.5 flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors ${on ? "bg-vera" : "bg-[#8d8597]"}`}><span className={`size-5 rounded-full bg-paper transition-transform ${on ? "translate-x-5" : ""}`} /></span>
      <span><span className="block font-semibold">{label}</span><span className="block text-soft">{help}</span></span>
    </button>
  );
}

export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(event) => { if (event.target === ref.current) onClose(); }} aria-label={title} className={`m-auto w-[calc(100%-2rem)] rounded-[28px] bg-paper p-0 text-ink backdrop:bg-ink/70 ${wide ? "max-w-3xl" : "max-w-lg"}`}>
      {open && (
        <div className="p-6 sm:p-8">
          <div className="mb-5 flex items-start justify-between gap-4"><h2 className="title text-3xl">{title}</h2><button onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full hover:bg-fog"><X /></button></div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export const listen = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
