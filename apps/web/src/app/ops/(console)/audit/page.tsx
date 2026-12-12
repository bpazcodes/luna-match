import { APPOINTMENT_TYPES, FEATURE_LABELS, labelOf, STATES } from "@luna/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge, Empty, PageHeader, Panel, Skeleton, table } from "@/components/ops/kit";
import { opsStamp } from "@/lib/format";
import { opsApi } from "@/lib/ops";

export const metadata: Metadata = { title: "Audit log" };

export default function AuditPage(props: PageProps<"/ops/audit">) {
  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every match, with everything the engine saw: the intake, live availability, caseload, weights version and overrides. Open one to see the per-clinician scoring and replay it."
      />
      <Suspense fallback={<Skeleton className="h-[32rem]" />}>
        <Runs searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Runs({ searchParams }: { searchParams: PageProps<"/ops/audit">["searchParams"] }) {
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  const filters = {
    source: one(params.source),
    state: one(params.state),
    before: one(params.before),
  };
  const [{ runs, next_cursor }, { clinicians }] = await Promise.all([
    opsApi.audit(filters),
    opsApi.load(),
  ]);
  const names = Object.fromEntries(clinicians.map((c) => [c.clinician_id, c.full_name]));

  const select =
    "rounded-full border border-teal-800/15 bg-paper px-3 py-1.5 text-sm text-teal-900";
  return (
    <Panel
      flush
      title={
        <form className="flex flex-wrap items-center gap-2" aria-label="Filter the audit log">
          <select
            name="source"
            defaultValue={filters.source ?? ""}
            className={select}
            aria-label="Source"
          >
            <option value="">All sources</option>
            <option value="intake">Intake</option>
            <option value="rematch">Re-match</option>
          </select>
          <select
            name="state"
            defaultValue={filters.state ?? ""}
            className={select}
            aria-label="State"
          >
            <option value="">All states</option>
            {STATES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-full bg-teal-800 px-3.5 py-1.5 text-sm font-semibold text-paper"
          >
            Filter
          </button>
          {(filters.source || filters.state || filters.before) && (
            <Link href="/ops/audit" className="text-sm font-medium text-teal-700 hover:underline">
              Clear
            </Link>
          )}
        </form>
      }
    >
      {runs.length === 0 ? (
        <Empty>No matches yet. Run one from the patient app.</Empty>
      ) : (
        <div className={table.wrap}>
          <table className={table.table}>
            <thead className={table.head}>
              <tr>
                <th className={table.th}>When</th>
                <th className={table.th}>Request</th>
                <th className={table.th}>Top match</th>
                <th className={table.th}>Relaxed</th>
                <th className={`${table.th} text-right`}>Weights</th>
                <th className={`${table.th} text-right`}>Time</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className={`${table.row} hover:bg-cream/60`}>
                  <td className={`${table.td} whitespace-nowrap`}>
                    <Link
                      href={`/ops/audit/${r.id}`}
                      className="font-semibold text-teal-800 underline-offset-2 hover:underline"
                    >
                      {opsStamp(r.created_at)}
                    </Link>
                    <span className="block font-mono text-[0.7rem] text-muted">{r.id}</span>
                  </td>
                  <td className={table.td}>
                    <span>
                      {labelOf(STATES, r.state)} · {labelOf(APPOINTMENT_TYPES, r.appointment_type)}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {r.source === "rematch" && <Badge tone="solid">Re-match</Badge>}
                      {r.urgency_level === "immediate" && <Badge tone="amber">Urgent</Badge>}
                      {r.show_crisis_resources && <Badge tone="clay">Crisis resources</Badge>}
                    </span>
                  </td>
                  <td className={table.td}>
                    {r.supply_gap ? (
                      <Badge tone="clay">Supply gap</Badge>
                    ) : (
                      <>
                        {names[r.top_clinician_id ?? ""] ?? r.top_clinician_id}
                        <span className="block text-xs text-muted">
                          Score {r.top_score} · {r.result_count} shown
                        </span>
                      </>
                    )}
                  </td>
                  <td className={table.td}>
                    {r.relaxed.length === 0 ? (
                      <span className="text-xs text-muted">Nothing</span>
                    ) : (
                      <span className="flex flex-wrap gap-1">
                        {r.relaxed.map((p) => (
                          <Badge key={p} tone="muted">
                            {FEATURE_LABELS[p]}
                          </Badge>
                        ))}
                      </span>
                    )}
                  </td>
                  <td className={`${table.td} text-right tabular-nums`}>v{r.config_version}</td>
                  <td
                    className={`${table.td} whitespace-nowrap text-right tabular-nums text-muted`}
                  >
                    {Math.round(r.latency_ms)} ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {next_cursor && (
        <div className="border-t border-teal-800/8 px-5 py-3 text-right">
          <Link
            href={`/ops/audit?${new URLSearchParams({ ...(filters.source && { source: filters.source }), ...(filters.state && { state: filters.state }), before: next_cursor })}`}
            className="text-sm font-semibold text-teal-700 hover:underline"
          >
            Older matches →
          </Link>
        </div>
      )}
    </Panel>
  );
}
