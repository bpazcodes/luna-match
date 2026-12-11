/**
 * Eligibility (hard rules), the patient-fit score, load balancing and override boosts.
 */
import {
  type Clinician,
  type EngineConfig,
  type ExclusionReason,
  FEATURE_IDS,
  type FeatureId,
  type FeatureScore,
  type Override,
  type PatientIntake,
  ROLE_FOR_APPOINTMENT,
} from "@luna/shared";

// ── Hard eligibility ────────────────────────────────────────────────────────
// Never relaxed. Order matters only for which reason gets logged first.

export interface EligibilityInput {
  intake: PatientIntake;
  clinician: Clinician;
  overrides: Override[];
  excludedIds: ReadonlySet<string>;
}

export function checkEligibility({
  intake,
  clinician,
  overrides,
  excludedIds,
}: EligibilityInput):
  | { eligible: true }
  | { eligible: false; reason: ExclusionReason; overrideId?: string } {
  if (!clinician.licensed_states.includes(intake.state)) {
    return { eligible: false, reason: "not_licensed_in_state" };
  }
  if (
    clinician.role !== ROLE_FOR_APPOINTMENT[intake.appointment_type] ||
    !clinician.appointment_types.includes(intake.appointment_type)
  ) {
    return { eligible: false, reason: "wrong_appointment_type" };
  }
  if (clinician.active_patients >= clinician.max_active_patients) {
    return { eligible: false, reason: "at_capacity" };
  }
  if (!clinician.accepting_new_patients) {
    return { eligible: false, reason: "not_accepting_new_patients" };
  }
  const exclude = overrides.find((o) => o.clinician_id === clinician.id && o.type === "exclude");
  if (exclude) return { eligible: false, reason: "override_excluded", overrideId: exclude.id };
  const pause = overrides.find(
    (o) => o.clinician_id === clinician.id && o.type === "pause_new_matches",
  );
  if (pause) return { eligible: false, reason: "override_paused", overrideId: pause.id };
  if (excludedIds.has(clinician.id)) return { eligible: false, reason: "continuity_excluded" };
  return { eligible: true };
}

// ── Patient-fit score ───────────────────────────────────────────────────────

/**
 * fit = Σ(weight × score) / Σ(weight), over the features that apply to this patient.
 * Leaving out features that don't apply keeps every score on the same 0–100 scale.
 */
export function fitScore(features: Record<FeatureId, FeatureScore>): number {
  let weighted = 0;
  let totalWeight = 0;
  for (const id of FEATURE_IDS) {
    const f = features[id];
    if (!f.applies || f.weight <= 0) continue;
    weighted += f.weight * f.score;
    totalWeight += f.weight;
  }
  return totalWeight === 0 ? 0 : (100 * weighted) / totalWeight;
}

// ── Load balancing (brief: medium priority) ─────────────────────────────────

/**
 * How busy a clinician is, 0 (idle) to 1 (full):
 * 60% current caseload, 40% how many new matches they received this week.
 */
export function utilization(clinician: Clinician, config: EngineConfig): number {
  const caseload = clinician.active_patients / clinician.max_active_patients;
  const recent = Math.min(1, clinician.matches_last_7d / config.load_balancing.weekly_match_target);
  return Math.min(1, 0.6 * caseload + 0.4 * recent);
}

/**
 * The patient-first guardrail: load balancing can move a clinician by at most
 * ±max_nudge_points (default 2.5). It reorders clinicians who fit about equally well,
 * and can never lift a weaker fit above a clearly better one.
 */
export function loadNudge(clinician: Clinician, config: EngineConfig): number {
  const max = config.load_balancing.max_nudge_points;
  return 2 * max * (0.5 - utilization(clinician, config));
}

// ── Overrides ───────────────────────────────────────────────────────────────

export const MAX_BOOST_POINTS = 5;

/** Overrides that are in effect right now and in scope for this patient. */
export function activeOverrides(
  overrides: readonly Override[],
  intake: PatientIntake,
  asOf: string,
): Override[] {
  const now = Temporal.Instant.from(asOf);
  return overrides.filter((o) => {
    if (Temporal.Instant.compare(Temporal.Instant.from(o.created_at), now) > 0) return false;
    if (o.expires_at && Temporal.Instant.compare(Temporal.Instant.from(o.expires_at), now) <= 0)
      return false;
    if (o.scope.states && !o.scope.states.includes(intake.state)) return false;
    if (o.scope.insurers) {
      const insurer = intake.insurance_provider;
      if (insurer === "self_pay" || !o.scope.insurers.includes(insurer)) return false;
    }
    return true;
  });
}

/** Sum of boost overrides for a clinician, capped at MAX_BOOST_POINTS. */
export function boostFor(clinicianId: string, overrides: readonly Override[]) {
  const boosts = overrides.filter((o) => o.type === "boost" && o.clinician_id === clinicianId);
  const points = Math.min(
    MAX_BOOST_POINTS,
    boosts.reduce((sum, o) => sum + (o.boost_points ?? 0), 0),
  );
  return { points, overrideIds: boosts.map((o) => o.id) };
}
