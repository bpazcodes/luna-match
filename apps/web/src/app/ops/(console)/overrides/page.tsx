import { labelOf, STATES } from "@luna/shared";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ActionButton } from "@/components/ops/action-button";
import { Badge, Empty, PageHeader, Panel, Skeleton, table } from "@/components/ops/kit";
import { opsDate, opsStamp } from "@/lib/format";
import { type OverrideRow, opsApi } from "@/lib/ops";
import { revokeOverride } from "../../actions";
import { OverrideForm } from "./override-form";

export const metadata: Metadata = { title: "Overrides" };

const TYPE_LABEL: Record<OverrideRow["type"], string> = {
  exclude: "Exclude",
  pause_new_matches: "Pause new matches",
  boost: "Boost",
};
const STATE_TONE = {
  active: "teal",
  scheduled: "amber",
  expired: "muted",
  revoked: "muted",
} as const;

export default function OverridesPage() {
  return (
    <>
      <PageHeader
        title="Overrides"
        description="Operator rules on top of the scoring: take someone out of matching (leave, credentialing), pause new patients while keeping current ones, or give a bounded boost of up to 5 points. Each needs a reason and is logged on every match it touches."
      />
      <Suspense fallback={<Skeleton className="h-[32rem]" />}>
        <Overrides />
      </Suspense>
    </>
  );
}

async function Overrides() {
  const [{ overrides }, { clinicians }] = await Promise.all([opsApi.overrides(), opsApi.load()]);
  const names = Object.fromEntries(clinicians.map((c) => [c.clinician_id, c.full_name]));
  const options = clinicians
    .map((c) => ({ id: c.clinician_id, name: c.full_name, states: c.licensed_states }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <Panel
        title="All overrides"
        description="Including expired and revoked, for the record"
        flush
      >
        {overrides.length === 0 ? (
          <Empty>No overrides yet.</Empty>
        ) : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead className={table.head}>
                <tr>
                  <th className={table.th}>Rule</th>
                  <th className={table.th}>Why</th>
                  <th className={table.th}>Window</th>
                  <th className={table.th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {overrides.map((o) => (
                  <tr key={o.id} className={table.row}>
                    <td className={table.td}>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={STATE_TONE[o.state]}>{o.state}</Badge>
                        <span className="font-semibold">
                          {TYPE_LABEL[o.type]}
                          {o.type === "boost" && ` +${o.boost_points}`}
                        </span>
                      </span>
                      <span className="mt-1 block">{names[o.clinician_id] ?? o.clinician_id}</span>
                      {o.scope.states?.length ? (
                        <span className="block text-xs text-muted">
                          Only in {o.scope.states.map((s) => labelOf(STATES, s)).join(", ")}
                        </span>
                      ) : null}
                    </td>
                    <td className={table.td}>
                      {o.reason}
                      <span className="block text-xs text-muted">by {o.created_by}</span>
                    </td>
                    <td className={`${table.td} whitespace-nowrap text-xs text-muted`}>
                      <span title={opsStamp(o.created_at)}>
                        {opsDate(o.created_at)} → {o.expires_at ? opsDate(o.expires_at) : "no end"}
                      </span>
                      {o.revoked_at && (
                        <span className="block">
                          Revoked {opsDate(o.revoked_at)} by {o.revoked_by}
                        </span>
                      )}
                    </td>
                    <td className={`${table.td} text-right`}>
                      {(o.state === "active" || o.state === "scheduled") && (
                        <ActionButton
                          action={revokeOverride.bind(null, o.id)}
                          tone="danger"
                          confirm={`Revoke "${TYPE_LABEL[o.type]}" for ${names[o.clinician_id] ?? o.clinician_id}?`}
                        >
                          Revoke
                        </ActionButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel title="New override">
        <OverrideForm clinicians={options} />
      </Panel>
    </div>
  );
}
