/**
 * The matching pipeline.
 *
 *   intake → hard eligibility → feature scores → fit score
 *          → load nudge + override boost → rank (full matches first)
 *          → relaxation ladder → urgent safety net → explain
 *
 * Pure function: no database, no network, no clock. Same input → same output,
 * which is what makes every match in the audit log replayable.
 */
import {
  type AvailabilitySnapshot,
  type Clinician,
  type ClinicianEvaluation,
  type EngineConfig,
  FEATURE_IDS,
  type FeatureId,
  type FeatureScore,
  type MatchResult,
  type Override,
  type PatientIntake,
  type RelaxablePreference,
  type Relaxation,
} from "@luna/shared";
import type { ClinicianAvailability } from "./availability";
import {
  buildDifferences,
  buildExplanation,
  buildOverlaps,
  closeGroupLabel,
  FULL_MATCH_GROUP,
  reasonCodes,
  relaxationMessage,
  SOONEST_GROUP,
} from "./explain";
import { FEATURES, isAvailable, isInNetwork, unmetPreferences } from "./features";
import { activeOverrides, boostFor, checkEligibility, fitScore, loadNudge } from "./scoring";

export interface MatchContext {
  /** Re-match: never show these again (the current clinician and any the patient declined). */
  exclude_clinician_ids?: string[];
  /** Continuity of care: a returning patient's current clinician is kept first if still eligible. */
  pinned_clinician_id?: string;
}

export interface MatchInput {
  intake: PatientIntake;
  clinicians: readonly Clinician[];
  availability: AvailabilitySnapshot;
  config: EngineConfig;
  overrides?: readonly Override[];
  context?: MatchContext;
  /** The moment the match is computed for (ISO). Passed in, never read from the clock. */
  as_of: string;
}

export interface MatchOutput {
  results: MatchResult[];
  evaluations: ClinicianEvaluation[];
  relaxations: Relaxation[];
  overrides_applied: { override_id: string; clinician_id: string }[];
  show_crisis_resources: boolean;
  supply_gap: boolean;
}

const NO_AVAILABILITY: ClinicianAvailability = { next_available_at: null, open_time_slots: [] };

interface Candidate {
  clinician: Clinician;
  availability: ClinicianAvailability;
  features: Record<FeatureId, FeatureScore>;
  fit: number;
  nudge: number;
  boost: number;
  rankScore: number;
  unmet: RelaxablePreference[];
  /**
   * How far down the relaxation ladder this clinician sits: 0 = full match; otherwise the
   * position (1-based) of the hardest preference they miss. Language is relaxed last, so a
   * clinician who speaks the patient's language but is out-of-network (level 4) ranks above
   * one who is in-network but doesn't speak it (level 5).
   */
  level: number;
  pinned: boolean;
}

export function runMatch(input: MatchInput): MatchOutput {
  const { intake, config, as_of: asOf } = input;
  // Defense in depth: medication appointments never use clinical needs.
  const patient: PatientIntake =
    intake.appointment_type === "medication" ? { ...intake, clinical_needs: [] } : intake;
  const weights = config.weights[patient.urgency_level];
  const overrides = activeOverrides(input.overrides ?? [], patient, asOf);
  const excludedIds = new Set(input.context?.exclude_clinician_ids ?? []);
  const pinnedId = input.context?.pinned_clinician_id;

  const evaluations: ClinicianEvaluation[] = [];
  const candidates: Candidate[] = [];
  const overridesApplied: MatchOutput["overrides_applied"] = [];

  // 1–2. Eligibility, then scoring for everyone who passes.
  for (const clinician of input.clinicians) {
    const eligibility = checkEligibility({ intake: patient, clinician, overrides, excludedIds });
    if (!eligibility.eligible) {
      evaluations.push({
        clinician_id: clinician.id,
        eligible: false,
        exclusion_reason: eligibility.reason,
      });
      if (eligibility.overrideId) {
        overridesApplied.push({ override_id: eligibility.overrideId, clinician_id: clinician.id });
      }
      continue;
    }

    const availability = input.availability[clinician.id] ?? NO_AVAILABILITY;
    const features = Object.fromEntries(
      FEATURE_IDS.map((id) => {
        const value = FEATURES[id]({ intake: patient, clinician, availability, asOf, config });
        return [id, { ...value, weight: weights[id] }];
      }),
    ) as Record<FeatureId, FeatureScore>;

    const fit = fitScore(features);
    const nudge = loadNudge(clinician, config);
    const boost = boostFor(clinician.id, overrides);
    for (const id of boost.overrideIds)
      overridesApplied.push({ override_id: id, clinician_id: clinician.id });

    const unmet = unmetPreferences(features);
    candidates.push({
      clinician,
      availability,
      features,
      fit,
      nudge,
      boost: boost.points,
      rankScore: fit + nudge + boost.points,
      unmet,
      level: relaxationLevel(unmet, config),
      pinned: clinician.id === pinnedId,
    });
  }

  // 3. Rank: pinned (continuity) first, then full matches, then close matches by how soft
  //    the missed preference is; within each group by rank score.
  candidates.sort(compareCandidates);

  // 4. Relaxation ladder: loosen one preference at a time until enough clinicians qualify.
  const selection = selectWithRelaxation(candidates, config);
  const relaxed = selection.relaxed;

  // 4b. Urgent safety net: if nobody shown can see an urgent patient within 72 hours but an
  //     eligible clinician can, show the soonest one too, even if they miss a preference.
  const soonest =
    patient.urgency_level === "immediate"
      ? soonestAvailable(candidates, selection.shown, asOf)
      : undefined;
  const shown = soonest
    ? withSoonest(selection.shown, soonest, config.max_results)
    : selection.shown;

  // 5. Patient-facing results, with the section heading each one sits under.
  const groupOf = groupLabeler(shown, patient, config, soonest);
  const results: MatchResult[] = shown.map((c, index) => ({
    rank: index + 1,
    clinician_id: c.clinician.id,
    full_name: c.clinician.full_name,
    pronouns: c.clinician.pronouns,
    credentials: c.clinician.credentials,
    score: Math.round(c.fit),
    match_type: c.unmet.length === 0 ? "full" : "close",
    available: isAvailable(c.availability.next_available_at, asOf),
    next_available_at: c.availability.next_available_at,
    explanation: buildExplanation(patient, c.clinician, c.availability, asOf),
    overlapping_attributes: buildOverlaps(patient, c.clinician, c.availability, asOf),
    differences: buildDifferences(patient, c.clinician, c.unmet),
    in_network: isInNetwork(patient, c.clinician),
    group: groupOf(c),
  }));

  // 6. Audit detail for every eligible candidate (shown or not).
  const rankOf = new Map(shown.map((c, i) => [c.clinician.id, i + 1]));
  for (const c of candidates) {
    evaluations.push({
      clinician_id: c.clinician.id,
      eligible: true,
      exclusion_reason: null,
      features: c.features,
      fit_score: round2(c.fit),
      load_nudge: round2(c.nudge),
      override_boost: c.boost,
      rank_score: round2(c.rankScore),
      unmet_preferences: c.unmet,
      reason_codes: [
        ...reasonCodes(patient, c.availability, c.features, asOf),
        ...(c.boost > 0 ? ["OVERRIDE_BOOST"] : []),
        ...(c.pinned ? ["CONTINUITY_OF_CARE"] : []),
        ...(c === soonest ? ["SOONEST_FOR_URGENT"] : []),
      ],
      rank: rankOf.get(c.clinician.id) ?? null,
    });
  }

  // Only report relaxations that actually let a shown clinician in.
  const used = relaxed.filter((p) => shown.some((c) => c.unmet.includes(p)));

  return {
    results,
    evaluations,
    relaxations: used.map((preference) => ({
      preference,
      message: relaxationMessage(preference, patient),
    })),
    overrides_applied: overridesApplied,
    show_crisis_resources: patient.urgency_level === "immediate",
    supply_gap: candidates.length === 0,
  };
}

function relaxationLevel(unmet: readonly RelaxablePreference[], config: EngineConfig): number {
  if (unmet.length === 0) return 0;
  const positions = unmet.map((p) => config.relaxation.order.indexOf(p));
  // A preference missing from the configured order can never be relaxed.
  return positions.includes(-1) ? Number.POSITIVE_INFINITY : Math.max(...positions) + 1;
}

function compareCandidates(a: Candidate, b: Candidate): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  if (a.level !== b.level) return a.level - b.level;
  if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
  return a.clinician.id.localeCompare(b.clinician.id); // deterministic tie-break
}

/**
 * Full matches meet every stated preference. If there are fewer than
 * `min_full_matches`, relax preferences in the configured order (time windows first,
 * language last) until enough clinicians qualify, or nothing is left to relax.
 */
function selectWithRelaxation(ranked: Candidate[], config: EngineConfig) {
  const relaxed: RelaxablePreference[] = [];
  const qualifies = (c: Candidate) => c.pinned || c.level <= relaxed.length;

  let pool = ranked.filter(qualifies);
  for (const preference of config.relaxation.order) {
    if (pool.length >= config.relaxation.min_full_matches) break;
    relaxed.push(preference);
    pool = ranked.filter(qualifies);
  }
  return { shown: pool.slice(0, config.max_results), relaxed };
}

/** The eligible clinician with the earliest opening within 72 hours, if none is shown yet. */
function soonestAvailable(
  ranked: Candidate[],
  shown: Candidate[],
  asOf: string,
): Candidate | undefined {
  const opensSoon = (c: Candidate) => isAvailable(c.availability.next_available_at, asOf);
  if (shown.some(opensSoon)) return undefined;
  // `ranked` is already in rank order, so ties on time keep the better-ranked clinician.
  return ranked
    .filter((c) => !shown.includes(c) && opensSoon(c))
    .reduce<Candidate | undefined>(
      (best, c) =>
        !best ||
        Date.parse(c.availability.next_available_at as string) <
          Date.parse(best.availability.next_available_at as string)
          ? c
          : best,
      undefined,
    );
}

/** Puts the soonest clinician after full matches and before close ones, within max_results. */
function withSoonest(shown: Candidate[], soonest: Candidate, maxResults: number): Candidate[] {
  const kept = shown.length >= maxResults ? shown.slice(0, maxResults - 1) : shown;
  const firstClose = kept.findIndex((c) => !c.pinned && c.unmet.length > 0);
  return firstClose === -1
    ? [...kept, soonest]
    : [...kept.slice(0, firstClose), soonest, ...kept.slice(firstClose)];
}

/**
 * Close matches are grouped by exactly which preferences they miss. Headings name only the
 * preferences that differ between the groups on screen, so each heading explains its group.
 */
function groupLabeler(
  shown: Candidate[],
  patient: PatientIntake,
  config: EngineConfig,
  soonest?: Candidate,
) {
  const close = shown.filter((c) => c.unmet.length > 0 && !c.pinned && c !== soonest);
  const keyOf = (unmet: readonly RelaxablePreference[]) => `close:${[...unmet].sort().join("+")}`;
  const missedAnywhere = new Set(close.flatMap((c) => c.unmet));
  const distinguishing = [...missedAnywhere].filter(
    (p) => !close.every((c) => c.unmet.includes(p)),
  );

  return (c: Candidate): MatchResult["group"] => {
    if (c.pinned) return { key: "current", label: "Your current clinician" };
    if (c === soonest) return { ...SOONEST_GROUP };
    if (c.unmet.length === 0) return { ...FULL_MATCH_GROUP };
    return {
      key: keyOf(c.unmet),
      label: closeGroupLabel(patient, c.unmet, distinguishing, config.relaxation.order),
    };
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
