import {
  GENDER_PREFERENCES,
  INSURERS,
  LANGUAGES,
  labelOf,
  type MatchResponse,
  type MatchResult,
  SELF_PAY,
  SPECIALTIES,
  STATES,
  TIME_SLOTS,
} from "@luna/shared";

export type BreakdownItem = { key: string; met: boolean; label: string };

/**
 * One line per thing the patient asked for, marked met or not, for the checklist under
 * "Why this match?" on a match card. Built from the patient's intake and the result's
 * overlapping attributes, so a partly covered request (postpartum yes, anxiety no) shows
 * both lines.
 * Appointment type is left out: every result offers it, so it would only add noise.
 */
export function buildBreakdown(intake: MatchResponse["intake"], result: MatchResult) {
  const has = (attribute: string, value: string) =>
    result.overlapping_attributes.some((o) => o.attribute === attribute && o.value === value);
  const overlapLabel = (attribute: string, value: string) =>
    result.overlapping_attributes.find((o) => o.attribute === attribute && o.value === value)
      ?.label;

  const items: BreakdownItem[] = [
    { key: "state", met: true, label: `Licensed in ${labelOf(STATES, intake.state)}` },
  ];

  if (intake.insurance_provider !== SELF_PAY) {
    const insurer = labelOf(INSURERS, intake.insurance_provider);
    items.push(
      result.in_network
        ? { key: "insurance", met: true, label: `Accepts ${insurer}` }
        : { key: "insurance", met: false, label: `Out-of-network for ${insurer}` },
    );
  }

  const language = labelOf(LANGUAGES, intake.language);
  items.push(
    has("language", intake.language)
      ? { key: "language", met: true, label: `Speaks ${language}` }
      : { key: "language", met: false, label: `Doesn't speak ${language}` },
  );

  if (intake.gender_preference !== "no_preference") {
    const met = result.overlapping_attributes.some((o) => o.attribute === "gender");
    const preferred = labelOf(GENDER_PREFERENCES, intake.gender_preference);
    items.push({
      key: "gender",
      met,
      label: met
        ? `${preferred}, as you preferred`
        : (result.differences.find((d) => d.startsWith("Is a ")) ??
          "Doesn't match your gender preference"),
    });
  }

  for (const need of intake.clinical_needs) {
    const label = labelOf(SPECIALTIES, need);
    items.push(
      has("specialty", need)
        ? { key: `specialty-${need}`, met: true, label }
        : { key: `specialty-${need}`, met: false, label: `${label}: not listed as a focus` },
    );
  }

  for (const slot of intake.preferred_time_slots) {
    const label = labelOf(TIME_SLOTS, slot);
    items.push(
      has("time_slot", slot)
        ? { key: `time-${slot}`, met: true, label: overlapLabel("time_slot", slot) ?? label }
        : { key: `time-${slot}`, met: false, label: `${label}: no openings right now` },
    );
  }

  const met = items.filter((i) => i.met).length;
  const summary =
    met === items.length
      ? "Meets everything you asked for"
      : `Meets ${met} of ${items.length} things you asked for`;

  return { items, summary };
}
