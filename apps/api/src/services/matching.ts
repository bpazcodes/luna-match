/**
 * Runs a match: gather inputs from the data sources, run the pure engine, write the audit
 * record, raise Care Navigation escalations when needed.
 *
 * The audit record stores every input the engine saw (intake, availability, load, config
 * version, overrides, context), so any match can be replayed later with the same result.
 */
import { performance } from "node:perf_hooks";
import { type MatchContext, runMatch, stateTimezone } from "@luna/engine";
import type { EngineConfig, MatchResponse, MatchRun, PatientIntake } from "@luna/shared";
import { desc, eq } from "drizzle-orm";
import { matchRuns } from "../db/schema";
import type { Deps } from "../deps";
import { newId } from "../lib/ids";
import {
  availabilitySnapshot,
  clinicianSource,
  configSource,
  loadOf,
  overrideSource,
} from "../sources";

export interface MatchOptions {
  source: MatchRun["source"];
  /** Reuse the patient's reference (re-match); a new one is created otherwise. */
  patient_ref?: string;
  context?: MatchContext;
}

/** Everything the engine needs, read from the data sources at one moment. */
async function gatherInputs(deps: Deps, intake: PatientIntake, asOf: string) {
  const clinicians = clinicianSource.licensedIn(deps.db, intake.state);
  const availability = await availabilitySnapshot(
    deps.scheduling,
    clinicians.map((c) => c.id),
    asOf,
    stateTimezone(intake.state),
  );
  const { version, config } = configSource.active(deps.db);
  const overrides = overrideSource.inForce(deps.db, asOf);
  return { clinicians, availability, version, config, overrides };
}

export async function createMatch(
  deps: Deps,
  intake: PatientIntake,
  options: MatchOptions,
): Promise<MatchRun> {
  const started = performance.now();
  const asOf = deps.clock();
  const { clinicians, availability, version, config, overrides } = await gatherInputs(
    deps,
    intake,
    asOf,
  );
  const context = options.context ?? {};

  const output = runMatch({
    intake,
    clinicians,
    availability,
    config,
    overrides,
    context,
    as_of: asOf,
  });

  const run: MatchRun = {
    id: newId("mt"),
    created_at: asOf,
    source: options.source,
    patient_ref: options.patient_ref ?? newId("pt"),
    intake,
    config_version: version,
    as_of: asOf,
    availability_snapshot: availability,
    evaluations: output.evaluations,
    results: output.results,
    relaxations: output.relaxations,
    overrides_applied: output.overrides_applied,
    overrides_active: overrides,
    load_snapshot: Object.fromEntries(clinicians.map((c) => [c.id, loadOf(c)])),
    context,
    show_crisis_resources: output.show_crisis_resources,
    supply_gap: output.supply_gap,
    latency_ms: Math.round((performance.now() - started) * 100) / 100,
  };

  saveRun(deps, run);
  await escalateIfNeeded(deps, run);
  return run;
}

/**
 * Ops "what if": the same live inputs ranked with the active weights and with a draft
 * configuration, side by side. Nothing is recorded; no patient sees it.
 */
export async function previewMatch(deps: Deps, intake: PatientIntake, draft: EngineConfig) {
  const asOf = deps.clock();
  const { clinicians, availability, config, overrides } = await gatherInputs(deps, intake, asOf);
  const rank = (cfg: EngineConfig) =>
    runMatch({ intake, clinicians, availability, config: cfg, overrides, as_of: asOf }).results.map(
      (r) => ({
        rank: r.rank,
        clinician_id: r.clinician_id,
        full_name: r.full_name,
        score: r.score,
        match_type: r.match_type,
        group: r.group.label,
      }),
    );
  const current = rank(config);
  const candidate = rank(draft);
  const moves = candidate.map((r) => {
    const before = current.find((c) => c.clinician_id === r.clinician_id);
    return { clinician_id: r.clinician_id, from: before?.rank ?? null, to: r.rank };
  });
  return { as_of: asOf, current, candidate, moves };
}

function saveRun(deps: Deps, run: MatchRun) {
  const top = run.results[0];
  deps.db
    .insert(matchRuns)
    .values({
      id: run.id,
      created_at: run.created_at,
      source: run.source,
      patient_ref: run.patient_ref,
      state: run.intake.state,
      appointment_type: run.intake.appointment_type,
      urgency_level: run.intake.urgency_level,
      config_version: run.config_version,
      result_count: run.results.length,
      top_clinician_id: top?.clinician_id ?? null,
      top_score: top?.score ?? null,
      relaxed: run.relaxations.map((r) => r.preference),
      show_crisis_resources: run.show_crisis_resources,
      supply_gap: run.supply_gap,
      latency_ms: run.latency_ms,
      record: run,
    })
    .run();
}

/** Nobody can serve the patient, or an urgent patient has nobody available soon: a human follows up. */
async function escalateIfNeeded(deps: Deps, run: MatchRun) {
  const where = `${run.intake.state}, ${run.intake.appointment_type}`;
  if (run.supply_gap) {
    await deps.escalations.raise({
      type: "supply_gap",
      priority: run.intake.urgency_level === "immediate" ? "urgent" : "normal",
      patient_ref: run.patient_ref,
      summary: `No clinician can currently take a new ${run.intake.appointment_type} patient in ${run.intake.state}. Match ${run.id}.`,
    });
  } else if (run.intake.urgency_level === "immediate" && !run.results.some((r) => r.available)) {
    await deps.escalations.raise({
      type: "urgent_intake",
      priority: "urgent",
      patient_ref: run.patient_ref,
      summary: `Urgent intake (${where}): no match has an opening in the next 72 hours. Match ${run.id}.`,
    });
  }
}

// ── Reading matches back ────────────────────────────────────────────────────

export function getRun(deps: Deps, id: string): MatchRun | undefined {
  return deps.db
    .select({ record: matchRuns.record })
    .from(matchRuns)
    .where(eq(matchRuns.id, id))
    .get()?.record;
}

/** All runs for one patient, newest first. */
export function runsForPatient(deps: Deps, patientRef: string): MatchRun[] {
  return deps.db
    .select({ record: matchRuns.record })
    .from(matchRuns)
    .where(eq(matchRuns.patient_ref, patientRef))
    .orderBy(desc(matchRuns.created_at))
    .all()
    .map((r) => r.record);
}

/** What the patient sees: the brief's output plus relaxation notices and safety flags. */
export function toResponse(run: MatchRun): MatchResponse {
  return {
    match_id: run.id,
    created_at: run.created_at,
    patient_ref: run.patient_ref,
    source: run.source,
    intake: run.intake,
    results: run.results,
    relaxations: run.relaxations,
    show_crisis_resources: run.show_crisis_resources,
    supply_gap: run.supply_gap,
  };
}

// ── Replay (audit) ──────────────────────────────────────────────────────────

/**
 * Re-runs the engine on exactly the inputs stored in the audit record and checks the
 * outcome is identical. This is what lets compliance answer "why was this patient shown
 * these clinicians?" months later.
 */
export function replayRun(deps: Deps, run: MatchRun) {
  const config = configSource.byVersion(deps.db, run.config_version)?.config;
  if (!config) throw new Error(`Engine config v${run.config_version} is missing`);

  const clinicians = clinicianSource
    .byIds(deps.db, Object.keys(run.load_snapshot))
    .map((c) => ({ ...c, ...run.load_snapshot[c.id] }));

  const replayed = runMatch({
    intake: run.intake,
    clinicians,
    availability: run.availability_snapshot,
    config,
    overrides: run.overrides_active,
    context: run.context,
    as_of: run.as_of,
  });

  const summarize = (results: MatchRun["results"]) =>
    results.map((r) => ({ rank: r.rank, clinician_id: r.clinician_id, score: r.score }));
  const original = summarize(run.results);
  const again = summarize(replayed.results);
  const identical =
    JSON.stringify(replayed.results) === JSON.stringify(run.results) &&
    JSON.stringify(replayed.evaluations) === JSON.stringify(run.evaluations);

  return {
    match_id: run.id,
    identical,
    config_version: run.config_version,
    original,
    replayed: again,
  };
}
