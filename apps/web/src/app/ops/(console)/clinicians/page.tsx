import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge, Meter, PageHeader, Panel, Skeleton, table } from "@/components/ops/kit";
import { opsApi } from "@/lib/ops";

export const metadata: Metadata = { title: "Caseload" };

export default function CliniciansPage() {
  return (
    <>
      <PageHeader
        title="Caseload"
        description="Load balancing uses these numbers to nudge equally good matches toward less busy clinicians, by at most a few points, so it never puts a weaker fit first."
      />
      <Suspense fallback={<Skeleton className="h-[32rem]" />}>
        <Roster />
      </Suspense>
    </>
  );
}

async function Roster() {
  const [{ clinicians }, { overrides }] = await Promise.all([opsApi.load(), opsApi.overrides()]);
  const active = overrides.filter((o) => o.state === "active");
  const busy = clinicians.filter((c) => c.utilization >= 0.8).length;

  return (
    <Panel
      title={`${clinicians.length} clinicians`}
      description={`${busy} at 80% load or more · ${clinicians.filter((c) => !c.accepting_new_patients).length} not accepting new patients`}
      flush
    >
      <div className={table.wrap}>
        <table className={table.table}>
          <thead className={table.head}>
            <tr>
              <th className={table.th}>Clinician</th>
              <th className={table.th}>Licensed in</th>
              <th className={`${table.th} text-right`}>Patients</th>
              <th className={`${table.th} text-right`}>New this week</th>
              <th className={table.th}>Load</th>
              <th className={table.th}>Status</th>
            </tr>
          </thead>
          <tbody>
            {clinicians.map((c) => {
              const rules = active.filter((o) => o.clinician_id === c.clinician_id);
              return (
                <tr key={c.clinician_id} className={table.row}>
                  <td className={table.td}>
                    <span className="font-semibold">{c.full_name}</span>
                    <span className="block text-xs text-muted">
                      {c.role === "therapist" ? "Therapist" : "Prescriber"}
                    </span>
                  </td>
                  <td className={`${table.td} text-xs`}>{c.licensed_states.join(", ")}</td>
                  <td className={`${table.td} text-right tabular-nums`}>
                    {c.active_patients}
                    <span className="text-muted"> / {c.max_active_patients}</span>
                  </td>
                  <td className={`${table.td} text-right tabular-nums`}>{c.matches_last_7d}</td>
                  <td className={table.td}>
                    <Meter value={c.utilization} label={`${c.full_name} load`} />
                  </td>
                  <td className={table.td}>
                    <div className="flex flex-wrap gap-1">
                      {!c.accepting_new_patients && <Badge tone="muted">Not accepting</Badge>}
                      {rules.map((o) => (
                        <Badge key={o.id} tone={o.type === "boost" ? "amber" : "clay"}>
                          {o.type === "boost"
                            ? `Boost +${o.boost_points}`
                            : o.type === "exclude"
                              ? "Excluded"
                              : "Paused"}
                        </Badge>
                      ))}
                      {c.accepting_new_patients && rules.length === 0 && (
                        <Badge tone="teal">Accepting</Badge>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
