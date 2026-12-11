import { z } from "zod";
import { INSURER_IDS, STATE_CODES } from "../vocabulary";

/**
 * The scoring features. Each one scores a clinician 0–1 for a given patient.
 * See docs/02-matching-logic.md for how each is computed.
 */
export const FEATURE_IDS = [
  "availability",
  "insurance",
  "specialty",
  "language",
  "gender",
  "time_slots",
  "clinical_depth",
] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];

export const FEATURE_LABELS: Record<FeatureId, string> = {
  availability: "Availability",
  insurance: "Insurance",
  specialty: "Specialty",
  language: "Language",
  gender: "Gender",
  time_slots: "Time windows",
  clinical_depth: "Clinical depth",
};

export const WeightsSchema = z.object(
  Object.fromEntries(FEATURE_IDS.map((id) => [id, z.number().min(0).max(1)])) as Record<
    FeatureId,
    z.ZodNumber
  >,
);
export type Weights = z.infer<typeof WeightsSchema>;

/** Preferences the engine may relax (one at a time, in order) when full matches are scarce. */
export const RELAXABLE_PREFERENCES = [
  "time_slots",
  "gender",
  "specialty",
  "insurance",
  "language",
] as const;
export type RelaxablePreference = (typeof RELAXABLE_PREFERENCES)[number];

/**
 * Everything an operator can tune, versioned as one unit so every match can be
 * replayed with the exact configuration that produced it.
 */
export const EngineConfigSchema = z.object({
  version: z.number().int().positive(),
  /** One weight profile per urgency level. */
  weights: z.object({ flexible: WeightsSchema, immediate: WeightsSchema }),
  /** Feature flags. clinical_depth is the brief's "optional / future" clinical match score. */
  flags: z.object({ clinical_depth: z.boolean() }),
  /** Load balancing may move a clinician's rank score by at most ± this many points. */
  load_balancing: z.object({
    max_nudge_points: z.number().min(0).max(10),
    /** New matches per clinician per week considered "fully loaded" for the recent-matches signal. */
    weekly_match_target: z.number().int().positive(),
  }),
  relaxation: z.object({
    /** Relax preferences while fewer than this many clinicians match every preference. */
    min_full_matches: z.number().int().min(1).max(10),
    order: z.array(z.enum(RELAXABLE_PREFERENCES)),
  }),
  max_results: z.number().int().min(1).max(20),
  note: z.string().default(""),
  created_by: z.string().default("system"),
  created_at: z.iso.datetime().optional(),
});
export type EngineConfig = z.infer<typeof EngineConfigSchema>;

/** Default configuration: version 1. Reasoning is in docs/02-matching-logic.md. */
export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  version: 1,
  weights: {
    flexible: {
      specialty: 0.28,
      insurance: 0.22,
      availability: 0.2,
      language: 0.12,
      time_slots: 0.1,
      gender: 0.08,
      clinical_depth: 0.1, // only used when the clinical_depth flag is on
    },
    immediate: {
      availability: 0.38,
      insurance: 0.2,
      specialty: 0.16,
      language: 0.12,
      time_slots: 0.06,
      gender: 0.08,
      clinical_depth: 0.05,
    },
  },
  flags: { clinical_depth: false },
  load_balancing: { max_nudge_points: 2.5, weekly_match_target: 6 },
  relaxation: {
    min_full_matches: 3,
    order: ["time_slots", "gender", "specialty", "insurance", "language"],
  },
  max_results: 6,
  note: "Initial configuration",
  created_by: "system",
};

// ── Override rules ──────────────────────────────────────────────────────────

export const OVERRIDE_TYPES = ["exclude", "pause_new_matches", "boost"] as const;
export type OverrideType = (typeof OVERRIDE_TYPES)[number];

/**
 * Operator rules applied on top of scoring. Every override needs a reason and is logged
 * on each match it affects. Continuity-of-care rules (re-match) are applied from the
 * re-match request itself, not stored here.
 */
export const OverrideSchema = z.object({
  id: z.string(),
  type: z.enum(OVERRIDE_TYPES),
  clinician_id: z.string(),
  /** Boost only: added to the rank score. Capped so the patient-first guardrail still holds. */
  boost_points: z.number().min(0).max(5).optional(),
  /** Optional scope: the rule only applies to matches in these states / for these insurers. */
  scope: z
    .object({
      states: z.array(z.enum(STATE_CODES)).optional(),
      insurers: z.array(z.enum(INSURER_IDS)).optional(),
    })
    .default({}),
  reason: z.string().min(3),
  created_by: z.string(),
  created_at: z.iso.datetime(),
  expires_at: z.iso.datetime().nullable(),
});
export type Override = z.infer<typeof OverrideSchema>;
