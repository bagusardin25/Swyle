"use client";

import { type CSSProperties, type ElementType, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { FitLine } from "../fit-line";

/** True once the element has come far enough into view. It never goes back. */
export function useSeen(ref: RefObject<HTMLElement | null>, amount = 0.35) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    // A wiped element is clipped to nothing at first, so its parent is watched in its place.
    const node = ref.current?.dataset.from === "wipe" ? ref.current.parentElement : ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setSeen(true); observer.disconnect(); } }, { rootMargin: `0px 0px -${Math.round(amount * 40)}% 0px`, threshold: 0.01 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, amount]);
  return seen;
}

/**
 * Text and blocks that come in once.
 * left/right: slides in from that side. up: rises out of a line. settle: small lift for running text.
 */
export function Reveal({ as: Tag = "div", from = "settle", delay = 0, when, className = "", children, ...rest }: { as?: ElementType; from?: "left" | "right" | "up" | "settle" | "wipe"; delay?: number; /** Decides for itself when to come in, instead of waiting to be scrolled to. */ when?: boolean; className?: string; children: ReactNode; id?: string }) {
  const ref = useRef<HTMLElement>(null), scrolled = useSeen(ref), seen = when ?? scrolled;
  return <Tag ref={ref} data-from={from} data-seen={seen || undefined} style={{ "--delay": `${delay}ms` } as CSSProperties} className={`reveal ${className}`} {...rest}>{children}</Tag>;
}

/** A headline whose words climb out of the line below them, one after another. */
export function Words({ children, className = "", as: Tag = "h2", id, step = 55 }: { children: string; className?: string; as?: ElementType; id?: string; step?: number }) {
  const ref = useRef<HTMLElement>(null), seen = useSeen(ref);
  return <Tag ref={ref} id={id} className={className} data-seen={seen || undefined} aria-label={children}>{children.split(" ").map((word, index) => <span key={index} aria-hidden="true"><span className="word"><span style={{ "--delay": `${index * step}ms` } as CSSProperties}>{word}</span></span>{" "}</span>)}</Tag>;
}

/** Poster lines that fill the width. Each can come from its own side. */
export function Poster({ lines, height, from = ["left", "right"], className = "", seen = true, refs }: { lines: string[]; height: string; from?: ("left" | "right" | "up" | "stretch")[]; className?: string; seen?: boolean; refs?: RefObject<(HTMLSpanElement | null)[]> }) {
  return (
    <span className={`poster block ${className}`} aria-label={lines.join(" ")}>
      {lines.map((line, index) => (
        <span key={line} aria-hidden="true" ref={(node) => { if (refs?.current) refs.current[index] = node; }} className="block will-change-transform">
          <span className="slam block" data-from={from[index % from.length]} data-seen={seen || undefined} style={{ "--delay": `${index * 90}ms` } as CSSProperties}><FitLine height={height}>{line}</FitLine></span>
        </span>
      ))}
    </span>
  );
}
