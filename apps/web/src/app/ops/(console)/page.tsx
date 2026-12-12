import { FEATURE_LABELS, RELAXABLE_PREFERENCES } from "@luna/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionButton } from "@/components/ops/action-button";
import { Badge, PageHeader, Panel, Skeleton, Stat } from "@/components/ops/kit";
import { LiveFeed } from "@/components/ops/live-feed";
import { percent } from "@/lib/format";
import { opsApi } from "@/lib/ops";
import { resetDemo } from "../actions";

export const metadata: Metadata = { title: "Overview" };

export default function OverviewPage() {
  return (
    <>
      <PageHeader
        title="Overview"
        description="Are patients getting good matches, quickly, in-network, without overloading anyone? Last 7 days."
        action={
          <ActionButton
            action={resetDemo}
            tone="danger"
            confirm="Reload the demo data? This clears the audit log, bookings, overrides and weight versions."
          >
            Reset demo data
          </ActionButton>
        }
      />
      <Suspense fallback={<OverviewSkeleton />}>
        <Overview />
      </Suspense>
    </>
  );
}

async function Overview() {
  const [o, feed] = await Promise.all([opsApi.overview(), opsApi.feed()]);
  const maxRelaxed = Math.max(1, ...Object.values(o.relaxations));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label="Matches"
          info="Every time the engine ranked clinicians in the last 7 days, from a new intake or from a patient asking to switch (re-match)."
          value={o.matches}
          hint={`${o.matches_by_source.intake} intake · ${o.matches_by_source.rematch} re-match`}
        />
        <Stat
          label="Full-match rate"
          info="Share of matches where at least 3 clinicians met every preference, so nothing had to be relaxed. A low rate points to thin supply for a state, language or insurer. Matches with nobody eligible at all are left out."
          value={percent(o.full_match_rate)}
          hint="Nothing had to be relaxed"
        />
        <Stat
          label="Top match in-network"
          info="Share of matches whose first result accepts the patient's insurance plan. Self-pay patients count as not in-network."
          value={percent(o.top_match_in_network_rate)}
          hint="Top result takes their plan"
        />
        <Stat
          label="Top match open ≤72h"
          info="Share of matches whose first result has an opening in the next 3 days, the brief's definition of “available”."
          value={percent(o.top_match_available_72h_rate)}
          hint="Can be seen within 3 days"
        />
        <Stat
          label="Average top score"
          info="Average match score (0 to 100) of the first result: how well the best option fits what patients asked for. Load balancing and boosts change the order, never this score."
          value={o.average_top_score ?? "–"}
          hint="Fit out of 100"
        />
        <Stat
          label="Match → booking"
          info="Share of matches that led to a booked first session. This is the north-star metric."
          value={percent(o.match_to_booking_rate)}
          hint="Matches that led to a booking"
        />
        <Stat
          label="Open escalations"
          info="Cases waiting for a Care Navigator: safety concerns, urgent patients with no opening within 72 hours, supply gaps and re-match requests. Counts every open case, not just the last 7 days."
          value={o.escalations_open.total}
          hint={
            <Link href="/ops/escalations" className="underline underline-offset-2">
              {o.escalations_open.urgent} urgent · open inbox
            </Link>
          }
          tone={o.escalations_open.urgent > 0 ? "alert" : "default"}
        />
        <Stat
          label="Match latency"
          info="How long the engine takes to rank clinicians. p50 is the typical match; p95 is the slowest 1 in 20."
          value={o.latency_ms.p50 === null ? "–" : `${Math.round(o.latency_ms.p50)} ms`}
          hint={o.latency_ms.p95 === null ? "p50" : `p50 · p95 ${Math.round(o.latency_ms.p95)} ms`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <LiveFeed initial={feed} />

        <div className="space-y-6">
          <Panel
            title="What we had to relax"
            description="Matches where a preference was loosened to show enough clinicians"
          >
            <ul className="space-y-2.5">
              {RELAXABLE_PREFERENCES.map((p) => (
                <li key={p} className="grid grid-cols-[7rem_1fr_2rem] items-center gap-3 text-sm">
                  <span className="text-teal-900">{FEATURE_LABELS[p]}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-teal-800/8">
                    <span
                      className="block h-full rounded-full bg-amber-400"
                      style={{ width: `${(o.relaxations[p] / maxRelaxed) * 100}%` }}
                    />
                  </span>
                  <span className="text-right tabular-nums text-muted">{o.relaxations[p]}</span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            title="Supply gaps"
            description="Nobody licensed and accepting for this state and care type"
          >
            {o.supply_gaps.length === 0 ? (
              <p className="text-sm text-muted">None this week.</p>
            ) : (
              <ul className="space-y-2">
                {o.supply_gaps.map((g) => (
                  <li key={g.where} className="flex items-center justify-between text-sm">
                    <span className="text-teal-900">{g.where}</span>
                    <Badge tone="clay">{g.count} patients</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Safety & explanations">
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-muted">Crisis resources shown</dt>
              <dd className="text-right tabular-nums text-teal-900">{o.crisis_resources_shown}</dd>
              <dt className="text-muted">Explanations by AI</dt>
              <dd className="text-right tabular-nums text-teal-900">{o.explanations.llm}</dd>
              <dt className="text-muted">Plain summaries (fallback)</dt>
              <dd className="text-right tabular-nums text-teal-900">{o.explanations.template}</dd>
              <dt className="text-muted">Active weights</dt>
              <dd className="text-right">
                <Link href="/ops/rules" className="font-semibold text-teal-700 hover:underline">
                  Version {o.config_version}
                </Link>
              </dd>
            </dl>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Skeleton className="h-96" />
        <Skeleton className="h-96" />
      </div>
    </div>
  );
}
