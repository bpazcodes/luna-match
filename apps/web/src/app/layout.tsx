import type { Metadata } from "next";
import { Figtree, Fraunces } from "next/font/google";
import Link from "next/link";
import { MoonMark } from "@/components/moon-mark";
import "./globals.css";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["SOFT", "opsz"],
});
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Luna Match", template: "%s · Luna Match" },
  description:
    "Find a clinician who fits you: licensed in your state, in your network, available soon.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${figtree.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-paper focus:px-4 focus:py-2"
        >
          Skip to content
        </a>
        <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-teal-800"
            aria-label="Luna Match, home"
          >
            <MoonMark className="size-8" />
            <span className="font-display text-xl tracking-tight">Luna Match</span>
          </Link>
          <span className="rounded-full border border-teal-800/15 bg-paper/70 px-3 py-1 text-xs font-medium text-muted">
            Candidate prototype
          </span>
        </header>
        <main id="main" className="flex-1">
          {children}
        </main>
        <footer className="mx-auto w-full max-w-5xl px-5 py-10 text-sm text-muted sm:px-8">
          <div className="flex flex-col gap-3 border-t border-teal-800/10 pt-6 sm:flex-row sm:items-start sm:justify-between">
            <p className="max-w-xl">
              Candidate prototype built for LunaJoy&rsquo;s technical challenge. Not an official
              LunaJoy product. All clinicians are fictional.
            </p>
            <p className="shrink-0">
              <Link href="/ops" className="font-medium text-teal-800 hover:underline">
                Care team console
              </Link>
              <span aria-hidden="true"> · </span>
              In crisis? Call or text{" "}
              <a
                className="font-semibold text-teal-800 underline underline-offset-2"
                href="tel:988"
              >
                988
              </a>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
