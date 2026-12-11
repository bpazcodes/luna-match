/**
 * Scoring features. Each one answers a single question about one clinician for one
 * patient, with a score from 0 (no fit) to 1 (perfect fit).
 *
 * `applies: false` means the question doesn't apply to this patient (e.g. no gender
 * preference). Its weight is then left out, so it neither helps nor hurts anyone.
 */
import {
  type ApproachTag,
  type Clinician,
  type EngineConfig,
  type FeatureId,
  type PatientIntake,
  PERINATAL_SPECIALTIES,
  type RelaxablePreference,
  SELF_PAY,
} from "@luna/shared";
import { type ClinicianAvailability, hoursUntil } from "./availability";

export interface FeatureInput {
  intake: PatientIntake;
  clinician: Clinician;
  availability: ClinicianAvailability;
  asOf: string;
  config: EngineConfig;
}

export interface FeatureValue {
  score: number;
  applies: boolean;
}

const NOT_APPLICABLE: FeatureValue = { score: 0, applies: false };

// ── 1. Availability (brief: high priority; bonus for real-time) ─────────────

/** Score by how soon the earliest open slot is. */
export const AVAILABILITY_TIERS = [
  { withinHours: 1, score: 1.0, code: "AVAILABLE_WITHIN_1H" },
  { withinHours: 24, score: 0.85, code: "AVAILABLE_WITHIN_24H" },
  { withinHours: 72, score: 0.65, code: "AVAILABLE_WITHIN_72H" },
  { withinHours: 168, score: 0.3, code: "AVAILABLE_WITHIN_7D" },
] as const;

export function availabilityTier(nextAvailableAt: string | null, asOf: string) {
  if (!nextAvailableAt) return null;
  const hours = hoursUntil(nextAvailableAt, asOf);
  return AVAILABILITY_TIERS.find((tier) => hours <= tier.withinHours) ?? null;
}

function availability({ availability, asOf }: FeatureInput): FeatureValue {
  return {
    score: availabilityTier(availability.next_available_at, asOf)?.score ?? 0,
    applies: true,
  };
}

/** Brief: "Availability (true/false)". True = an opening within the next 72 hours. */
export function isAvailable(nextAvailableAt: string | null, asOf: string): boolean {
  return nextAvailableAt !== null && hoursUntil(nextAvailableAt, asOf) <= 72;
}

// ── 2. Insurance (brief: high priority) ─────────────────────────────────────

export function isInNetwork(intake: PatientIntake, clinician: Clinician): boolean {
  return (
    intake.insurance_provider !== SELF_PAY &&
    clinician.insurances.includes(intake.insurance_provider)
  );
}

function insurance({ intake, clinician }: FeatureInput): FeatureValue {
  if (intake.insurance_provider === SELF_PAY) return NOT_APPLICABLE;
  return { score: isInNetwork(intake, clinician) ? 1 : 0, applies: true };
}

// ── 3. Specialty / clinical focus ───────────────────────────────────────────

export function sharedSpecialties(intake: PatientIntake, clinician: Clinician) {
  return intake.clinical_needs.filter((need) => clinician.specialties.includes(need));
}

function specialty({ intake, clinician }: FeatureInput): FeatureValue {
  // Medication appointments never use clinical needs (brief requirement).
  if (intake.appointment_type === "medication" || intake.clinical_needs.length === 0) {
    return NOT_APPLICABLE;
  }
  return {
    score: sharedSpecialties(intake, clinician).length / intake.clinical_needs.length,
    applies: true,
  };
}

// ── 4. Language ─────────────────────────────────────────────────────────────

function language({ intake, clinician }: FeatureInput): FeatureValue {
  return { score: clinician.languages.includes(intake.language) ? 1 : 0, applies: true };
}

// ── 5. Gender (optional preference) ─────────────────────────────────────────

function gender({ intake, clinician }: FeatureInput): FeatureValue {
  if (intake.gender_preference === "no_preference") return NOT_APPLICABLE;
  return { score: clinician.gender === intake.gender_preference ? 1 : 0, applies: true };
}

// ── 6. Preferred time windows (optional) ────────────────────────────────────

export function sharedTimeSlots(intake: PatientIntake, availability: ClinicianAvailability) {
  return intake.preferred_time_slots.filter((slot) => availability.open_time_slots.includes(slot));
}

function timeSlots({ intake, availability }: FeatureInput): FeatureValue {
  if (intake.preferred_time_slots.length === 0) return NOT_APPLICABLE;
  return {
    score: sharedTimeSlots(intake, availability).length / intake.preferred_time_slots.length,
    applies: true,
  };
}

// ── 7. Clinical depth (brief: optional / future; behind a flag) ─────────────

/** Approach tags that matter for this patient, inferred from what they told us. */
export function relevantApproachTags(intake: PatientIntake): ApproachTag[] {
  const tags: ApproachTag[] = [];
  const needs = intake.clinical_needs;
  if (needs.some((n) => PERINATAL_SPECIALTIES.includes(n))) tags.push("perinatal_certified");
  if (needs.includes("trauma") || needs.includes("birth_trauma")) tags.push("trauma_informed");
  if (intake.language !== "english") tags.push("culturally_responsive");
  return tags;
}

function clinicalDepth({ intake, clinician, config }: FeatureInput): FeatureValue {
  if (!config.flags.clinical_depth) return NOT_APPLICABLE;
  const relevant = relevantApproachTags(intake);
  if (relevant.length === 0) return NOT_APPLICABLE;
  const held = relevant.filter((tag) => clinician.approach_tags.includes(tag));
  return { score: held.length / relevant.length, applies: true };
}

// ── Registry ────────────────────────────────────────────────────────────────

export const FEATURES: Record<FeatureId, (input: FeatureInput) => FeatureValue> = {
  availability,
  insurance,
  specialty,
  language,
  gender,
  time_slots: timeSlots,
  clinical_depth: clinicalDepth,
};

/**
 * Stated preferences this clinician does not meet. Empty list = "full match".
 * Partial overlap counts as met (e.g. covers 1 of 2 needs, has openings in 1 of 2 windows).
 */
export function unmetPreferences(features: Record<FeatureId, FeatureValue>): RelaxablePreference[] {
  const preferences: RelaxablePreference[] = [
    "time_slots",
    "gender",
    "specialty",
    "insurance",
    "language",
  ];
  return preferences.filter((p) => features[p].applies && features[p].score === 0);
}
