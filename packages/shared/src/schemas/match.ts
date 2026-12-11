import { z } from "zod";
import { CREDENTIAL_IDS, TIME_SLOT_IDS } from "../vocabulary";
import { FEATURE_IDS, OverrideSchema, RELAXABLE_PREFERENCES } from "./engine-config";
import { PatientIntakeSchema } from "./intake";

// ── Patient-facing result (POST /match) ─────────────────────────────────────
// Contains what the brief asks for and nothing from the backend-only prioritization
// (weights, load, overrides stay in the audit log and the ops console).

export const OVERLAP_ATTRIBUTES = [
  "state",
  "appointment_type",
  "language",
  "gender",
  "insurance",
  "specialty",
  "time_slot",
  "availability",
] as const;

export const OverlapSchema = z.object({
  attribute: z.enum(OVERLAP_ATTRIBUTES),
  value: z.string(),
  label: z.string(),
});
export type Overlap = z.infer<typeof OverlapSchema>;

export const MatchResultSchema = z.object({
  rank: z.number().int().positive(),
  clinician_id: z.string(),
  full_name: z.string(),
  pronouns: z.string(),
  credentials: z.enum(CREDENTIAL_IDS),
  /** 0–100: how well this clinician fits what the patient asked for. */
  score: z.number().int().min(0).max(100),
  /** "full" = meets every stated preference; "close" = shown after relaxing a preference. */
  match_type: z.enum(["full", "close"]),
  /** Brief: availability true/false = has an open slot within 72 hours. */
  available: z.boolean(),
  next_available_at: z.iso.datetime().nullable(),
  /** Short template explanation, e.g. "Licensed in Texas · In-network with Aetna · Available today". */
  explanation: z.string(),
  overlapping_attributes: z.array(OverlapSchema),
  /** For close matches: what differs from the patient's preferences, in plain words. */
  differences: z.array(z.string()),
  in_network: z.boolean(),
  /**
   * The results-page section this clinician belongs to. Full matches share one group;
   * close matches are grouped by what they offer and miss, e.g.
   * "Speak Portuguese · out-of-network" then "In-network · don't speak Portuguese".
   * Results arrive already ordered by group.
   */
  group: z.object({ key: z.string(), label: z.string() }),
});
export type MatchResult = z.infer<typeof MatchResultSchema>;

export const RelaxationSchema = z.object({
  preference: z.enum(RELAXABLE_PREFERENCES),
  message: z.string(),
});
export type Relaxation = z.infer<typeof RelaxationSchema>;

export const MATCH_SOURCES = ["intake", "rematch"] as const;

export const MatchResponseSchema = z.object({
  match_id: z.string(),
  created_at: z.iso.datetime(),
  /** Random reference for this patient journey (booking, feedback, re-match). Not identity. */
  patient_ref: z.string(),
  source: z.enum(MATCH_SOURCES),
  /** The preferences these results were computed for (for "adjust your preferences"). */
  intake: z.lazy(() => PatientIntakeSchema),
  results: z.array(MatchResultSchema),
  relaxations: z.array(RelaxationSchema),
  /** Shown when urgency is "immediate": 988 + Care Navigator, calmly worded. */
  show_crisis_resources: z.boolean(),
  /** No clinician serves this state + appointment type at all: route to Care Navigation. */
  supply_gap: z.boolean(),
});
export type MatchResponse = z.infer<typeof MatchResponseSchema>;

// ── Backend-only evaluation (audit log + ops console) ───────────────────────

export const FeatureScoreSchema = z.object({
  /** 0–1 */
  score: z.number().min(0).max(1),
  /** false = feature didn't apply to this patient (e.g. no gender preference); its weight is dropped. */
  applies: z.boolean(),
  weight: z.number(),
});
export type FeatureScore = z.infer<typeof FeatureScoreSchema>;

export const EXCLUSION_REASONS = [
  "not_licensed_in_state",
  "wrong_appointment_type",
  "not_accepting_new_patients",
  "at_capacity",
  "override_excluded",
  "override_paused",
  "continuity_excluded",
] as const;
export type ExclusionReason = (typeof EXCLUSION_REASONS)[number];

export const ClinicianEvaluationSchema = z.object({
  clinician_id: z.string(),
  eligible: z.boolean(),
  exclusion_reason: z.enum(EXCLUSION_REASONS).nullable(),
  features: z.record(z.enum(FEATURE_IDS), FeatureScoreSchema).optional(),
  fit_score: z.number().optional(),
  load_nudge: z.number().optional(),
  override_boost: z.number().optional(),
  rank_score: z.number().optional(),
  /** Preferences this clinician does not meet (empty = full match). */
  unmet_preferences: z.array(z.enum(RELAXABLE_PREFERENCES)).optional(),
  reason_codes: z.array(z.string()).optional(),
  rank: z.number().int().nullable().optional(),
});
export type ClinicianEvaluation = z.infer<typeof ClinicianEvaluationSchema>;

/** The live availability the engine saw, stored so a match can be replayed exactly. */
export const AvailabilitySnapshotSchema = z.record(
  z.string(),
  z.object({
    next_available_at: z.iso.datetime().nullable(),
    open_time_slots: z.array(z.enum(TIME_SLOT_IDS)),
  }),
);
export type AvailabilitySnapshot = z.infer<typeof AvailabilitySnapshotSchema>;

/** The parts of a clinician's record that change at runtime. */
export const LoadSnapshotSchema = z.object({
  active_patients: z.number().int(),
  matches_last_7d: z.number().int(),
  accepting_new_patients: z.boolean(),
});
export type LoadSnapshot = z.infer<typeof LoadSnapshotSchema>;

/** One row per match request: everything needed to explain and reproduce the decision. */
export const MatchRunSchema = z.object({
  id: z.string(),
  created_at: z.iso.datetime(),
  source: z.enum(MATCH_SOURCES),
  /** Random reference, not linked to identity. */
  patient_ref: z.string(),
  intake: z.lazy(() => PatientIntakeSchema),
  config_version: z.number().int(),
  as_of: z.iso.datetime(),
  availability_snapshot: AvailabilitySnapshotSchema,
  evaluations: z.array(ClinicianEvaluationSchema),
  results: z.array(MatchResultSchema),
  relaxations: z.array(RelaxationSchema),
  overrides_applied: z.array(z.object({ override_id: z.string(), clinician_id: z.string() })),
  /** Every override in force when the match ran (replay uses exactly these). */
  overrides_active: z.array(OverrideSchema),
  /** Live load per clinician when the match ran (replay uses exactly these). */
  load_snapshot: z.record(z.string(), LoadSnapshotSchema),
  /** Re-match context: excluded clinicians, or the current clinician kept first. */
  context: z.object({
    exclude_clinician_ids: z.array(z.string()).optional(),
    pinned_clinician_id: z.string().optional(),
  }),
  show_crisis_resources: z.boolean(),
  supply_gap: z.boolean(),
  latency_ms: z.number(),
});
export type MatchRun = z.infer<typeof MatchRunSchema>;
