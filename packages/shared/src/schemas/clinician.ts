import { z } from "zod";
import {
  APPOINTMENT_TYPE_IDS,
  APPROACH_TAG_IDS,
  CLINICIAN_GENDER_IDS,
  CLINICIAN_ROLES,
  CREDENTIAL_IDS,
  INSURER_IDS,
  LANGUAGE_IDS,
  SPECIALTY_IDS,
  STATE_CODES,
} from "../vocabulary";

const HourMinute = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM");

/**
 * A recurring block in the clinician's week, in the clinician's own timezone.
 * The mock scheduling service turns these into concrete bookable slots.
 */
export const ScheduleBlockSchema = z.object({
  day: z.number().int().min(0).max(6), // 0 = Sunday
  start: HourMinute,
  end: HourMinute,
});
export type ScheduleBlock = z.infer<typeof ScheduleBlockSchema>;

export const ClinicianSchema = z.object({
  id: z.string().regex(/^clin_\d{3}$/),
  full_name: z.string().min(3),
  pronouns: z.string(),
  gender: z.enum(CLINICIAN_GENDER_IDS),
  credentials: z.enum(CREDENTIAL_IDS),
  role: z.enum(CLINICIAN_ROLES),
  appointment_types: z.array(z.enum(APPOINTMENT_TYPE_IDS)).min(1),
  licensed_states: z.array(z.enum(STATE_CODES)).min(1),
  languages: z.array(z.enum(LANGUAGE_IDS)).min(1),
  specialties: z.array(z.enum(SPECIALTY_IDS)).min(1),
  approach_tags: z.array(z.enum(APPROACH_TAG_IDS)),
  insurances: z.array(z.enum(INSURER_IDS)),
  timezone: z.string(),
  years_experience: z.number().int().min(1),
  bio: z.string(),
  /** Load-balancing inputs. */
  max_active_patients: z.number().int().positive(),
  active_patients: z.number().int().min(0),
  matches_last_7d: z.number().int().min(0),
  accepting_new_patients: z.boolean(),
  schedule: z.array(ScheduleBlockSchema).min(1),
});
export type Clinician = z.infer<typeof ClinicianSchema>;

export const ClinicianListSchema = z.array(ClinicianSchema);
