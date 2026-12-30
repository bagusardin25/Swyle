import type { Metadata, Viewport } from "next";
import { Anybody, Onest } from "next/font/google";
import type { ReactNode } from "react";
import { StoreProvider } from "@/lib/store";
import "./globals.css";

const anybody = Anybody({ subsets: ["latin"], axes: ["wdth"], variable: "--font-anybody", display: "swap" });
const onest = Onest({ subsets: ["latin"], variable: "--font-onest", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Swyle: one video in, a week of posts out", template: "%s | Swyle" },
  description: "Give Swyle one video. A team of twelve cuts a week of finished posts, tests each on a stranger, and remembers every correction.",
};
export const viewport: Viewport = { themeColor: "#ff7ab8" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${anybody.variable} ${onest.variable}`} suppressHydrationWarning>
      <head>
        {/* Decided before the first paint, so nothing flashes in and then hides. */}
        <script dangerouslySetInnerHTML={{ __html: "matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.add('motion')" }} />
      </head>
      <body><StoreProvider>{children}</StoreProvider></body>
    </html>
  );
}
