import Link from "next/link";
import { ArrowRightIcon, buttonClasses, Card, CheckIcon } from "@/components/ui";

const PROMISES = [
  {
    title: "Only what's needed",
    body: "No name or contact details to see your matches. Just your state, coverage and what matters to you.",
  },
  {
    title: "Every match explained",
    body: "See why each clinician fits: licensed in your state, in your network, speaks your language, open soon.",
  },
  {
    title: "Room to change your mind",
    body: "If it isn't the right fit after a session or two, we'll help you find someone new.",
  },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-5xl px-5 sm:px-8">
      <section className="grid items-center gap-10 py-10 sm:py-16 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="animate-rise">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-teal-700">
            Therapy &amp; medication management
          </p>
          <h1 className="mt-4 font-display text-[2.6rem] leading-[1.08] text-teal-800 sm:text-6xl">
            Care that fits your life right now.
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-teal-900/80">
            Tell us a little about what you&rsquo;re going through and what matters to you. In about
            two minutes, you&rsquo;ll see clinicians licensed in your state, starting with the best
            fit.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link href="/intake" className={buttonClasses("primary", "lg")}>
              Find my match <ArrowRightIcon />
            </Link>
            <span className="text-sm text-muted">Takes about 2 minutes</span>
          </div>
        </div>

        <Card className="animate-rise p-6 [animation-delay:120ms] sm:p-8" aria-hidden="true">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
            A match looks like
          </p>
          <div className="mt-4 flex items-start gap-4">
            <span className="inline-flex size-12 items-center justify-center rounded-full bg-teal-100 font-display text-lg text-teal-900">
              RN
            </span>
            <div className="flex-1">
              <p className="font-semibold text-teal-900">Renata Navarro, LCSW</p>
              <p className="text-sm text-muted">she/her · 11 years</p>
            </div>
            <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-bold text-teal-800">
              97
            </span>
          </div>
          <p className="mt-4 inline-flex rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-teal-900 ring-1 ring-amber-400/40">
            Available today at 6:00 PM
          </p>
          <ul className="mt-4 space-y-2 text-sm text-teal-900/85">
            {[
              "In-network with Blue Cross Blue Shield",
              "Speaks Spanish",
              "Focuses on postpartum & anxiety",
            ].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <span className="text-teal-700">
                  <CheckIcon />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section className="grid gap-4 pb-6 sm:grid-cols-3" aria-label="What to expect">
        {PROMISES.map((p) => (
          <div key={p.title} className="rounded-2xl bg-cream-deep/60 p-5">
            <h2 className="font-display text-lg text-teal-800">{p.title}</h2>
            <p className="mt-2 text-[0.95rem] leading-relaxed text-teal-900/80">{p.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
