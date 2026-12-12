/**
 * Turns scores into words: overlapping attributes, the one-line explanation, what differs
 * for close matches, and the patient-facing messages when preferences were relaxed.
 */
import {
  CLINICIAN_GENDERS,
  type Clinician,
  type FeatureId,
  type FeatureScore,
  INSURERS,
  LANGUAGES,
  labelOf,
  type Overlap,
  type PatientIntake,
  type RelaxablePreference,
  SELF_PAY,
  SPECIALTIES,
  STATES,
  TIME_SLOTS,
} from "@luna/shared";
import { type ClinicianAvailability, hoursUntil } from "./availability";
import { availabilityTier, isInNetwork, sharedSpecialties, sharedTimeSlots } from "./features";

export function stateTimezone(state: PatientIntake["state"]): string {
  return STATES.find((s) => s.id === state)?.timezone ?? "America/New_York";
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function listText(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} & ${items.at(-1)}`;
}

// ── Availability phrase ─────────────────────────────────────────────────────

/** "Available within the hour", "Available today at 3:00 PM", "Next opening Mon, Dec 21"… */
export function availabilityPhrase(
  nextAvailableAt: string | null,
  asOf: string,
  timezone: string,
): string {
  if (!nextAvailableAt) return "No openings in the next 2 weeks";
  if (hoursUntil(nextAvailableAt, asOf) <= 1) return "Available within the hour";

  const next = Temporal.Instant.from(nextAvailableAt).toZonedDateTimeISO(timezone);
  const today = Temporal.Instant.from(asOf).toZonedDateTimeISO(timezone).toPlainDate();
  const days = today.until(next.toPlainDate(), { largestUnit: "days" }).days;
  const time = next.toLocaleString("en-US", { hour: "numeric", minute: "2-digit" });

  if (days === 0) return `Available today at ${time}`;
  if (days === 1) return `Available tomorrow at ${time}`;
  if (days < 7) return `Available ${next.toLocaleString("en-US", { weekday: "long" })} at ${time}`;
  return `Next opening ${next.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric" })}`;
}

// ── Overlapping attributes (brief: "list of overlapping attributes") ────────

export function buildOverlaps(
  intake: PatientIntake,
  clinician: Clinician,
  availability: ClinicianAvailability,
  asOf: string,
): Overlap[] {
  const overlaps: Overlap[] = [
    {
      attribute: "state",
      value: intake.state,
      label: `Licensed in ${labelOf(STATES, intake.state)}`,
    },
    {
      attribute: "appointment_type",
      value: intake.appointment_type,
      label:
        intake.appointment_type === "therapy" ? "Offers therapy" : "Offers medication management",
    },
  ];
  if (isInNetwork(intake, clinician)) {
    overlaps.push({
      attribute: "insurance",
      value: intake.insurance_provider,
      label: `Accepts ${labelOf(INSURERS, intake.insurance_provider)}`,
    });
  }
  if (clinician.languages.includes(intake.language)) {
    overlaps.push({
      attribute: "language",
      value: intake.language,
      label: `Speaks ${labelOf(LANGUAGES, intake.language)}`,
    });
  }
  if (
    intake.gender_preference !== "no_preference" &&
    clinician.gender === intake.gender_preference
  ) {
    overlaps.push({
      attribute: "gender",
      value: clinician.gender,
      label: `${labelOf(CLINICIAN_GENDERS, clinician.gender)}, as you preferred`,
    });
  }
  for (const need of sharedSpecialties(intake, clinician)) {
    overlaps.push({ attribute: "specialty", value: need, label: labelOf(SPECIALTIES, need) });
  }
  for (const slot of sharedTimeSlots(intake, availability)) {
    overlaps.push({
      attribute: "time_slot",
      value: slot,
      label: `${labelOf(TIME_SLOTS, slot)} open`,
    });
  }
  const tier = availabilityTier(availability.next_available_at, asOf);
  if (tier && tier.withinHours <= 72) {
    overlaps.push({
      attribute: "availability",
      value: tier.code,
      label: availabilityPhrase(availability.next_available_at, asOf, stateTimezone(intake.state)),
    });
  }
  return overlaps;
}

// ── One-line explanation (brief example: "Matches in state, accepts insurance, available now") ──

export function buildExplanation(
  intake: PatientIntake,
  clinician: Clinician,
  availability: ClinicianAvailability,
  asOf: string,
): string {
  const parts = [`Licensed in ${labelOf(STATES, intake.state)}`];

  if (intake.insurance_provider === SELF_PAY) parts.push("Self-pay");
  else if (isInNetwork(intake, clinician))
    parts.push(`In-network with ${labelOf(INSURERS, intake.insurance_provider)}`);
  else parts.push(`Out-of-network for ${labelOf(INSURERS, intake.insurance_provider)}`);

  parts.push(availabilityPhrase(availability.next_available_at, asOf, stateTimezone(intake.state)));

  if (intake.language !== "english" && clinician.languages.includes(intake.language)) {
    parts.push(`Speaks ${labelOf(LANGUAGES, intake.language)}`);
  }
  const specialties = sharedSpecialties(intake, clinician).map((s) =>
    lower(labelOf(SPECIALTIES, s)),
  );
  if (specialties.length > 0) parts.push(`Focuses on ${listText(specialties)}`);

  const windows = sharedTimeSlots(intake, availability).map((s) => lower(labelOf(TIME_SLOTS, s)));
  if (windows.length > 0) parts.push(`Has ${listText(windows)} open`);

  return parts.join(" · ");
}

// ── Close matches: what differs ─────────────────────────────────────────────

export function buildDifferences(
  intake: PatientIntake,
  clinician: Clinician,
  unmet: readonly RelaxablePreference[],
): string[] {
  const describe: Record<RelaxablePreference, () => string> = {
    language: () => `Doesn't speak ${labelOf(LANGUAGES, intake.language)}`,
    insurance: () =>
      `Not in-network with ${labelOf(INSURERS, intake.insurance_provider)}: self-pay or out-of-network benefits`,
    gender: () => `Is a ${lower(labelOf(CLINICIAN_GENDERS, clinician.gender))} clinician`,
    specialty: () => "Doesn't list your focus areas as a specialty",
    time_slots: () => "No openings in your preferred times",
  };
  return unmet.map((preference) => describe[preference]());
}

// ── Relaxation messages (shown above the results) ───────────────────────────

export function relaxationMessage(preference: RelaxablePreference, intake: PatientIntake): string {
  const state = labelOf(STATES, intake.state);
  switch (preference) {
    case "language":
      return `Some don't speak ${labelOf(LANGUAGES, intake.language)}: few clinicians in ${state} do right now. A Care Navigator can help arrange interpretation support.`;
    case "insurance":
      return `Some are out-of-network, because few clinicians in ${state} accept ${labelOf(INSURERS, intake.insurance_provider)} and match your other preferences. A Care Navigator can check your out-of-network benefits or self-pay options.`;
    case "gender":
      return "Some don't match your gender preference.";
    case "specialty":
      return "Some don't list your exact focus areas.";
    case "time_slots":
      return "Some have openings outside your preferred times.";
  }
}

// ── Result groups (section headings on the results page) ────────────────────

export const FULL_MATCH_GROUP = { key: "full", label: "Best matches for you" } as const;
/** Urgent patients only: the soonest opening, when no other result can see them within 72 hours. */
export const SOONEST_GROUP = { key: "soonest", label: "Soonest available" } as const;

/** How each preference reads as a heading when the group meets it, or misses it. */
function headingParts(
  intake: PatientIntake,
): Record<RelaxablePreference, { met: string; missed: string }> {
  const language = labelOf(LANGUAGES, intake.language);
  return {
    language: { met: `Speak ${language}`, missed: `Don't speak ${language}` },
    insurance: { met: "In-network", missed: "Out-of-network" },
    specialty: { met: "Focus on your needs", missed: "Other focus areas" },
    gender: { met: "Match your gender preference", missed: "Different gender than preferred" },
    time_slots: { met: "Open at your preferred times", missed: "Other times" },
  };
}

/**
 * Heading for a group of close matches that all miss exactly `unmet`.
 *
 * Only preferences that differ between the close groups on screen are named, so the
 * heading says what sets this group apart: e.g. "Speak Portuguese · out-of-network"
 * versus "In-network · don't speak Portuguese". What a group offers comes first, then
 * what it misses; within each, the more important preference (relaxed later) comes first.
 */
export function closeGroupLabel(
  intake: PatientIntake,
  unmet: readonly RelaxablePreference[],
  distinguishing: readonly RelaxablePreference[],
  order: readonly RelaxablePreference[],
): string {
  const parts = headingParts(intake);
  const byImportance = (a: RelaxablePreference, b: RelaxablePreference) =>
    order.indexOf(b) - order.indexOf(a);
  const named = distinguishing.length > 0 ? distinguishing : unmet;
  const offers = named
    .filter((p) => !unmet.includes(p))
    .sort(byImportance)
    .map((p) => parts[p].met);
  const misses = named
    .filter((p) => unmet.includes(p))
    .sort(byImportance)
    .map((p) => parts[p].missed);
  const lead = offers.length > 0 ? offers : ["Close matches"];
  return [...lead, ...misses].map((text, i) => (i === 0 ? text : lower(text))).join(" · ");
}

// ── Reason codes (audit log + ops console) ──────────────────────────────────

export function reasonCodes(
  intake: PatientIntake,
  availability: ClinicianAvailability,
  features: Record<FeatureId, FeatureScore>,
  asOf: string,
): string[] {
  const codes = ["LICENSED_IN_STATE", `OFFERS_${intake.appointment_type.toUpperCase()}`];
  codes.push(availabilityTier(availability.next_available_at, asOf)?.code ?? "NO_AVAILABILITY_7D");
  if (features.insurance.applies)
    codes.push(features.insurance.score === 1 ? "IN_NETWORK" : "OUT_OF_NETWORK");
  else codes.push("SELF_PAY");
  codes.push(features.language.score === 1 ? "LANGUAGE_MATCH" : "LANGUAGE_MISMATCH");
  if (features.gender.applies)
    codes.push(features.gender.score === 1 ? "GENDER_MATCH" : "GENDER_MISMATCH");
  if (features.specialty.applies) {
    const s = features.specialty.score;
    codes.push(s === 1 ? "SPECIALTY_FULL" : s > 0 ? "SPECIALTY_PARTIAL" : "SPECIALTY_NONE");
  }
  if (features.time_slots.applies) {
    const t = features.time_slots.score;
    codes.push(
      t === 1 ? "TIME_WINDOWS_FULL" : t > 0 ? "TIME_WINDOWS_PARTIAL" : "TIME_WINDOWS_NONE",
    );
  }
  if (features.clinical_depth.applies && features.clinical_depth.score > 0)
    codes.push("CLINICAL_DEPTH_MATCH");
  return codes;
}
