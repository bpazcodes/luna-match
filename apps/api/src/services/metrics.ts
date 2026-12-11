/**
 * Ops KPIs, computed from the audit log. Each one answers a question operations asks:
 * are patients getting good matches, quickly, in-network, without overloading anyone?
 */
import { utilization } from "@luna/engine";
import { RELAXABLE_PREFERENCES } from "@luna/shared";
import { gte } from "drizzle-orm";
import { bookings, escalations, explanations, matchRuns } from "../db/schema";
import type { Deps } from "../deps";
import { clinicianSource, configSource } from "../sources";

const rate = (part: number, whole: number) =>
  whole === 0 ? null : Math.round((part / whole) * 1000) / 10;

function percentile(values: number[], p: number) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? null;
}

export function overview(deps: Deps, days = 7) {
  const since = new Date(Date.parse(deps.clock()) - days * 86_400_000).toISOString();
  const runs = deps.db.select().from(matchRuns).where(gte(matchRuns.created_at, since)).all();
  const served = runs.filter((r) => !r.supply_gap);
  const tops = served.map((r) => r.record.results[0]).filter((r) => r !== undefined);

  const booked = new Set(
    deps.db
      .select({ match_id: bookings.match_id })
      .from(bookings)
      .where(gte(bookings.created_at, since))
      .all()
      .map((b) => b.match_id),
  );
  const openEscalations = deps.db
    .select()
    .from(escalations)
    .all()
    .filter((e) => e.status === "open");
  const explained = deps.db.select({ source: explanations.source }).from(explanations).all();

  const relaxedCount = Object.fromEntries(
    RELAXABLE_PREFERENCES.map((p) => [p, runs.filter((r) => r.relaxed.includes(p)).length]),
  );
  const supplyGaps = Object.entries(
    runs
      .filter((r) => r.supply_gap)
      .reduce<Record<string, number>>((acc, r) => {
        const key = `${r.state} · ${r.appointment_type}`;
        acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {}),
  ).map(([where, count]) => ({ where, count }));

  return {
    window_days: days,
    matches: runs.length,
    matches_by_source: {
      intake: runs.filter((r) => r.source === "intake").length,
      rematch: runs.filter((r) => r.source === "rematch").length,
    },
    /** No preference had to be relaxed. */
    full_match_rate: rate(served.filter((r) => r.relaxed.length === 0).length, served.length),
    top_match_in_network_rate: rate(tops.filter((t) => t.in_network).length, tops.length),
    top_match_available_72h_rate: rate(tops.filter((t) => t.available).length, tops.length),
    average_top_score: tops.length
      ? Math.round(tops.reduce((sum, t) => sum + t.score, 0) / tops.length)
      : null,
    match_to_booking_rate: rate(served.filter((r) => booked.has(r.id)).length, served.length),
    relaxations: relaxedCount,
    supply_gaps: supplyGaps,
    crisis_resources_shown: runs.filter((r) => r.show_crisis_resources).length,
    latency_ms: {
      p50: percentile(
        runs.map((r) => r.latency_ms),
        50,
      ),
      p95: percentile(
        runs.map((r) => r.latency_ms),
        95,
      ),
    },
    escalations_open: {
      total: openEscalations.length,
      urgent: openEscalations.filter((e) => e.data.priority === "urgent").length,
    },
    explanations: {
      llm: explained.filter((e) => e.source === "llm").length,
      template: explained.filter((e) => e.source === "template").length,
    },
    config_version: configSource.active(deps.db).version,
  };
}

/** Caseload per clinician, for the load-distribution view. */
export function loadDistribution(deps: Deps) {
  const { config } = configSource.active(deps.db);
  return clinicianSource
    .all(deps.db)
    .map((c) => ({
      clinician_id: c.id,
      full_name: c.full_name,
      role: c.role,
      licensed_states: c.licensed_states,
      active_patients: c.active_patients,
      max_active_patients: c.max_active_patients,
      matches_last_7d: c.matches_last_7d,
      accepting_new_patients: c.accepting_new_patients,
      utilization: Math.round(utilization(c, config) * 100) / 100,
    }))
    .sort((a, b) => b.utilization - a.utilization);
}
