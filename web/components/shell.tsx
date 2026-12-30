"use client";

import { BookOpen, CalendarDays, ChartNoAxesColumn, Clapperboard, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SAMPLE } from "@/lib/api";
import { useStore } from "@/lib/store";
import { Face } from "./ui";

const NAV = [
  { href: "/studio", label: "Studio", icon: Clapperboard, also: ["/room"] },
  { href: "/week", label: "This week", icon: CalendarDays, also: ["/cuts", "/kit"] },
  { href: "/style", label: "House Style", icon: BookOpen, also: [] },
  { href: "/accounts", label: "Accounts", icon: Users, also: [] },
  { href: "/results", label: "Results", icon: ChartNoAxesColumn, also: [] },
];

export function Wordmark({ className = "" }: { className?: string }) {
  return <Link href="/" className={`poster inline-flex min-h-11 items-center text-xl tracking-tight [font-variation-settings:'wdth'_120] ${className}`}>Swyle</Link>;
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { status, reload } = useStore();
  return (
    <div className="flex min-h-dvh flex-col pb-[4.5rem] lg:pb-0">
      <a href="#main" className="sr-only z-50 rounded-full bg-ink px-5 py-3 text-paper focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <header className="flex h-16 shrink-0 items-center gap-6 border-b-2 border-ink px-4 sm:px-6">
        <Wordmark />
        {SAMPLE && <span className="whitespace-nowrap rounded-full bg-sam px-3 py-1 text-sm font-semibold">Sample week</span>}
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t-2 border-ink bg-paper lg:static lg:ml-auto lg:flex lg:gap-1 lg:border-0">
          {NAV.map(({ href, label, icon: Icon, also }) => {
            const here = path === href || also.includes(path);
            return (
              <Link key={href} href={href} aria-current={here ? "page" : undefined} className={`flex min-h-[4.25rem] flex-col items-center justify-center gap-1 px-1 text-center text-xs font-semibold leading-none lg:min-h-11 lg:flex-row lg:rounded-full lg:px-4 lg:text-base ${here ? "bg-ink text-paper" : "hover:bg-fog"}`}>
                <Icon size={20} className="lg:hidden" aria-hidden="true" />{label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main id="main" className="flex flex-1 flex-col">
        {status === "ready" ? children : status === "loading" ? (
          <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4 p-10"><Face id="sam" size={72} className="animate-pulse" /><p className="text-soft">Getting your week</p></div>
        ) : (
          <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-4 p-10 text-center"><Face id="idris" size={72} /><h1 className="title text-4xl">Your week didn’t load</h1><p className="max-w-sm">Nothing is lost. Check your connection and ask again.</p><button className="btn btn-ink" onClick={reload}>Load it again</button></div>
        )}
      </main>
    </div>
  );
}
