import {
  APPOINTMENT_TYPES,
  type ClinicianEvaluation,
  type ExclusionReason,
  FEATURE_IDS,
  FEATURE_LABELS,
  GENDER_PREFERENCES,
  INSURERS,
  LANGUAGES,
  labelOf,
  type MatchRun,
  SELF_PAY,
  SPECIALTIES,
  STATES,
  TIME_SLOTS,
  URGENCY_LEVELS,
} from "@luna/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge, Panel, Skeleton, table } from "@/components/ops/kit";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { opsStamp } from "@/lib/format";
import { opsApi } from "@/lib/ops";
import { ReplayButton } from "./replay-button";

export const metadata: Metadata = { title: "Match record" };

const OVERRIDE_LABEL = { exclude: "Excluded", pause_new_matches: "Paused", boost: "Boost" };

const EXCLUSION_LABEL: Record<ExclusionReason, string> = {
  not_licensed_in_state: "Not licensed in state",
  wrong_appointment_type: "Doesn't offer this care",
  not_accepting_new_patients: "Not accepting new patients",
  at_capacity: "At capacity",
  override_excluded: "Excluded by override",
  override_paused: "New matches paused",
  continuity_excluded: "Seen before (re-match)",
};

export default function AuditDetailPage(props: PageProps<"/ops/audit/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem]" />}>
      <Detail params={props.params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: PageProps<"/ops/audit/[id]">["params"] }) {
  const { id } = await params;
  let data: Awaited<ReturnType<typeof opsApi.auditDetail>>;
  let roster: Awaited<ReturnType<typeof opsApi.load>>;
  try {
    [data, roster] = await Promise.all([opsApi.auditDetail(id), opsApi.load()]);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { run } = data;
  const names: Record<string, string> = {
    ...Object.fromEntries(roster.clinicians.map((c) => [c.clinician_id, c.full_name])),
    ...data.clinician_names,
  };
  const name = (cid: string) => names[cid] ?? cid;
  const ranked = run.evaluations
    .filter((e) => e.eligible)
    .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999) || (b.rank_score ?? 0) - (a.rank_score ?? 0));
  const excluded = run.evaluations.filter((e) => !e.eligible);
  const shown = new Set(run.results.map((r) => r.clinician_id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/ops/audit" className="text-sm font-medium text-teal-700 hover:underline">
            ← Audit log
          </Link>
          <h1 className="mt-2 font-display text-3xl text-teal-800">
            {labelOf(STATES, run.intake.state)} ·{" "}
            {labelOf(APPOINTMENT_TYPES, run.intake.appointment_type)}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {opsStamp(run.created_at)} · <span className="font-mono">{run.id}</span> · patient ref{" "}
            {run.patient_ref} · weights v{run.config_version} · {Math.round(run.latency_ms)} ms
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone={run.source === "rematch" ? "solid" : "teal"}>
              {run.source === "rematch" ? "Re-match" : "Intake"}
            </Badge>
            {run.show_crisis_resources && <Badge tone="clay">Crisis resources shown</Badge>}
            {run.supply_gap && <Badge tone="clay">Supply gap → Care Navigation</Badge>}
          </div>
        </div>
        <ReplayButton matchId={run.id} />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="What the patient asked for">
          <IntakeList run={run} />
        </Panel>
        <Panel title="What the engine decided">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                Relaxed preferences
              </dt>
              <dd className="mt-1 text-teal-900">
                {run.relaxations.length === 0
                  ? "None: enough clinicians met every preference."
                  : run.relaxations.map((r) => FEATURE_LABELS[r.preference]).join(" → ")}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                Overrides in force
              </dt>
              <dd className="mt-1 text-teal-900">
                {run.overrides_active.length === 0
                  ? "None"
                  : run.overrides_active.map((o) => (
                      <span key={o.id} className="block">
                        {OVERRIDE_LABEL[o.type]}
                        {o.type === "boost" && ` +${o.boost_points}`} · {name(o.clinician_id)}{" "}
                        <span className="text-muted">({o.reason})</span>
                        {run.overrides_applied.some((a) => a.override_id === o.id) && (
                          <Badge tone="amber">applied</Badge>
                        )}
                      </span>
                    ))}
              </dd>
            </div>
            {(run.context.exclude_clinician_ids?.length || run.context.pinned_clinician_id) && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Continuity of care
                </dt>
                <dd className="mt-1 text-teal-900">
                  {run.context.pinned_clinician_id &&
                    `Kept first: ${name(run.context.pinned_clinician_id)}. `}
                  {run.context.exclude_clinician_ids?.length
                    ? `Not shown again: ${run.context.exclude_clinician_ids.map(name).join(", ")}.`
                    : null}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                Shown to the patient
              </dt>
              <dd className="mt-1">
                <ol className="space-y-1">
                  {run.results.map((r) => (
                    <li key={r.clinician_id} className="flex items-baseline gap-2 text-teal-900">
                      <span className="w-4 text-right tabular-nums text-muted">{r.rank}</span>
                      <span className="flex-1">{r.full_name}</span>
                      <Badge tone={r.match_type === "full" ? "teal" : "muted"}>
                        {r.match_type === "full" ? "Full" : "Close"}
                      </Badge>
                      <span className="w-8 text-right font-semibold tabular-nums">{r.score}</span>
                    </li>
                  ))}
                </ol>
              </dd>
            </div>
          </dl>
        </Panel>
      </div>

      <Panel
        title="How each eligible clinician scored"
        description="Feature scores (0–1) times their weight give the fit score shown to the patient. Load nudge and override boost only change the order, never the score. “n/a” means the feature didn’t apply to this patient, so its weight was left out."
        flush
      >
        <div className={table.wrap}>
          <table className={cn(table.table, "text-xs")}>
            <thead className={table.head}>
              <tr>
                <th className={table.th}>#</th>
                <th className={table.th}>Clinician</th>
                {FEATURE_IDS.map((f) => (
                  <th key={f} className={`${table.th} text-right`}>
                    {FEATURE_LABELS[f]}
                    <span className="block font-normal normal-case">
                      w {weightOf(ranked[0], f)}
                    </span>
                  </th>
                ))}
                <th className={`${table.th} text-right`}>Fit</th>
                <th className={`${table.th} text-right`}>Load</th>
                <th className={`${table.th} text-right`}>Boost</th>
                <th className={`${table.th} text-right`}>Rank score</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((e) => (
                <tr
                  key={e.clinician_id}
                  className={cn(table.row, !shown.has(e.clinician_id) && "text-muted opacity-70")}
                >
                  <td className={`${table.td} tabular-nums`}>{e.rank ?? "–"}</td>
                  <td className={`${table.td} whitespace-nowrap`}>
                    <span className="font-semibold">{name(e.clinician_id)}</span>
                    {(e.unmet_preferences ?? []).length > 0 && (
                      <span className="block text-[0.7rem] text-muted">
                        Misses:{" "}
                        {(e.unmet_preferences ?? []).map((p) => FEATURE_LABELS[p]).join(", ")}
                      </span>
                    )}
                  </td>
                  {FEATURE_IDS.map((f) => {
                    const fs = e.features?.[f];
                    return (
                      <td
                        key={f}
                        className={cn(
                          `${table.td} text-right tabular-nums`,
                          !fs?.applies && "text-muted/60",
                        )}
                      >
                        {fs?.applies ? fs.score.toFixed(2) : "n/a"}
                      </td>
                    );
                  })}
                  <td className={`${table.td} text-right font-semibold tabular-nums`}>
                    {Math.round(e.fit_score ?? 0)}
                  </td>
                  <td className={`${table.td} text-right tabular-nums`}>{signed(e.load_nudge)}</td>
                  <td className={`${table.td} text-right tabular-nums`}>
                    {signed(e.override_boost)}
                  </td>
                  <td className={`${table.td} text-right tabular-nums`}>
                    {(e.rank_score ?? 0).toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title={`Not eligible · ${excluded.length}`} flush>
        <details className="group">
          <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-teal-700">
            Show why each clinician was filtered out
          </summary>
          <ul className="grid gap-x-6 gap-y-1.5 px-5 pb-4 text-sm sm:grid-cols-2">
            {excluded.map((e) => (
              <li key={e.clinician_id} className="flex justify-between gap-3">
                <span className="text-teal-900">{name(e.clinician_id)}</span>
                <span className="text-muted">
                  {e.exclusion_reason ? EXCLUSION_LABEL[e.exclusion_reason] : "–"}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </Panel>
    </div>
  );
}

function IntakeList({ run }: { run: MatchRun }) {
  const i = run.intake;
  const rows: [string, string][] = [
    ["Care", labelOf(APPOINTMENT_TYPES, i.appointment_type)],
    ["State", labelOf(STATES, i.state)],
    [
      "Payment",
      i.insurance_provider === SELF_PAY ? "Self-pay" : labelOf(INSURERS, i.insurance_provider),
    ],
    ["Language", labelOf(LANGUAGES, i.language)],
    ["Clinician gender", labelOf(GENDER_PREFERENCES, i.gender_preference)],
    ["Support with", i.clinical_needs.map((n) => labelOf(SPECIALTIES, n)).join(", ") || "–"],
    ["Times", i.preferred_time_slots.map((t) => labelOf(TIME_SLOTS, t)).join(", ") || "Any"],
    ["Urgency", labelOf(URGENCY_LEVELS, i.urgency_level)],
  ];
  return (
    <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="text-teal-900">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const weightOf = (e: ClinicianEvaluation | undefined, f: (typeof FEATURE_IDS)[number]) =>
  e?.features?.[f]?.weight.toFixed(2) ?? "–";

const signed = (n: number | undefined) => (!n ? "0" : `${n > 0 ? "+" : ""}${n.toFixed(1)}`);
