import { z } from "zod";
import {
  APPOINTMENT_TYPE_IDS,
  GENDER_PREFERENCE_IDS,
  INSURER_IDS,
  insurersForState,
  LANGUAGE_IDS,
  SELF_PAY,
  SPECIALTY_IDS,
  STATE_CODES,
  TIME_SLOT_IDS,
  URGENCY_LEVEL_IDS,
} from "../vocabulary";

/**
 * Patient intake: the 8 fields from the brief, with the brief's exact snake_case names.
 *
 * Deliberately collects no name, birth date or contact details: none are needed to match,
 * so none are stored in the audit log (data minimization).
 */
export const PatientIntakeSchema = z
  .object({
    state: z.enum(STATE_CODES),
    language: z.enum(LANGUAGE_IDS).default("english"),
    gender_preference: z.enum(GENDER_PREFERENCE_IDS).default("no_preference"),
    insurance_provider: z.enum([...INSURER_IDS, SELF_PAY]),
    appointment_type: z.enum(APPOINTMENT_TYPE_IDS),
    clinical_needs: z.array(z.enum(SPECIALTY_IDS)).max(5).default([]),
    preferred_time_slots: z.array(z.enum(TIME_SLOT_IDS)).default([]),
    urgency_level: z.enum(URGENCY_LEVEL_IDS).default("flexible"),
  })
  .superRefine((intake, ctx) => {
    if (intake.insurance_provider === SELF_PAY) return;
    const offered = insurersForState(intake.state).some((i) => i.id === intake.insurance_provider);
    if (!offered) {
      ctx.addIssue({
        code: "custom",
        path: ["insurance_provider"],
        message: `${intake.insurance_provider} is not offered in ${intake.state}`,
      });
    }
  })
  // Brief: "If the user selects medication, clinical needs should not be visible."
  // The UI hides the question; the API also drops any value sent, so it can never affect a match.
  .transform((intake) => ({
    ...intake,
    clinical_needs: intake.appointment_type === "medication" ? [] : unique(intake.clinical_needs),
    preferred_time_slots: unique(intake.preferred_time_slots),
  }));

/** What the client sends (defaults optional). */
export type PatientIntakeInput = z.input<typeof PatientIntakeSchema>;
/** What the engine receives (defaults applied, medication needs removed). */
export type PatientIntake = z.output<typeof PatientIntakeSchema>;

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}
