/**
 * The shared vocabulary of the product: every value a patient can pick and every
 * attribute a clinician can have. One list here drives the API validation, the
 * intake form options, the mock data generator and the docs.
 *
 * States and insurers mirror what LunaJoy lists publicly (Dec 2026).
 */

// ── States ──────────────────────────────────────────────────────────────────

export const STATES = [
  { id: "AK", label: "Alaska", timezone: "America/Anchorage" },
  { id: "CA", label: "California", timezone: "America/Los_Angeles" },
  { id: "DC", label: "Washington, D.C.", timezone: "America/New_York" },
  { id: "FL", label: "Florida", timezone: "America/New_York" },
  { id: "GA", label: "Georgia", timezone: "America/New_York" },
  { id: "IL", label: "Illinois", timezone: "America/Chicago" },
  { id: "MD", label: "Maryland", timezone: "America/New_York" },
  { id: "NC", label: "North Carolina", timezone: "America/New_York" },
  { id: "NJ", label: "New Jersey", timezone: "America/New_York" },
  { id: "NY", label: "New York", timezone: "America/New_York" },
  { id: "PA", label: "Pennsylvania", timezone: "America/New_York" },
  { id: "TX", label: "Texas", timezone: "America/Chicago" },
  { id: "VA", label: "Virginia", timezone: "America/New_York" },
] as const;

export type StateCode = (typeof STATES)[number]["id"];
export const STATE_CODES = STATES.map((s) => s.id) as [StateCode, ...StateCode[]];

// ── Languages ───────────────────────────────────────────────────────────────

export const LANGUAGES = [
  { id: "english", label: "English" },
  { id: "spanish", label: "Spanish" },
  { id: "portuguese", label: "Portuguese" },
  { id: "haitian_creole", label: "Haitian Creole" },
  { id: "mandarin", label: "Mandarin" },
] as const;

export type Language = (typeof LANGUAGES)[number]["id"];
export const LANGUAGE_IDS = LANGUAGES.map((l) => l.id) as [Language, ...Language[]];

// ── Gender ──────────────────────────────────────────────────────────────────

export const CLINICIAN_GENDERS = [
  { id: "female", label: "Woman" },
  { id: "male", label: "Man" },
  { id: "nonbinary", label: "Nonbinary" },
] as const;

export type ClinicianGender = (typeof CLINICIAN_GENDERS)[number]["id"];
export const CLINICIAN_GENDER_IDS = CLINICIAN_GENDERS.map((g) => g.id) as [
  ClinicianGender,
  ...ClinicianGender[],
];

export const GENDER_PREFERENCES = [
  ...CLINICIAN_GENDERS,
  { id: "no_preference", label: "No preference" },
] as const;

export type GenderPreference = (typeof GENDER_PREFERENCES)[number]["id"];
export const GENDER_PREFERENCE_IDS = GENDER_PREFERENCES.map((g) => g.id) as [
  GenderPreference,
  ...GenderPreference[],
];

// ── Insurance ───────────────────────────────────────────────────────────────

/** `states: "all"` = national carrier. Otherwise the plan only exists in those states. */
export const INSURERS = [
  { id: "aetna", label: "Aetna", states: "all" },
  { id: "bcbs", label: "Blue Cross Blue Shield", states: "all" },
  { id: "cigna", label: "Cigna", states: "all" },
  { id: "unitedhealthcare", label: "UnitedHealthcare", states: "all" },
  { id: "optum", label: "Optum", states: "all" },
  { id: "humana", label: "Humana", states: "all" },
  { id: "oscar", label: "Oscar Health", states: "all" },
  { id: "ambetter", label: "Ambetter", states: "all" },
  { id: "medicare", label: "Medicare", states: "all" },
  { id: "medicaid", label: "Medicaid", states: "all" },
  { id: "tricare", label: "Tricare", states: "all" },
  { id: "carefirst", label: "CareFirst BlueCross BlueShield", states: ["MD", "DC", "VA"] },
  { id: "horizon_bcbs", label: "Horizon BCBS New Jersey", states: ["NJ"] },
  { id: "fidelis_care", label: "Fidelis Care", states: ["NY"] },
  { id: "sunshine_health", label: "Sunshine Health", states: ["FL"] },
  { id: "superior_healthplan", label: "Superior HealthPlan", states: ["TX"] },
  { id: "caresource_georgia", label: "CareSource Georgia", states: ["GA"] },
  { id: "carolina_complete", label: "Carolina Complete Health", states: ["NC"] },
  { id: "keystone_first", label: "Keystone First", states: ["PA"] },
  { id: "meridian", label: "Meridian", states: ["IL"] },
] as const satisfies readonly {
  id: string;
  label: string;
  states: "all" | readonly StateCode[];
}[];

export type InsurerId = (typeof INSURERS)[number]["id"];
export const INSURER_IDS = INSURERS.map((i) => i.id) as [InsurerId, ...InsurerId[]];

/** Patients can always choose to pay out of pocket. */
export const SELF_PAY = "self_pay" as const;
export type InsuranceChoice = InsurerId | typeof SELF_PAY;

export function insurersForState(state: StateCode) {
  return INSURERS.filter(
    (i) => i.states === "all" || (i.states as readonly StateCode[]).includes(state),
  );
}

// ── Appointment type ────────────────────────────────────────────────────────

export const APPOINTMENT_TYPES = [
  {
    id: "therapy",
    label: "Therapy",
    description: "Talk with a licensed therapist, weekly or as needed.",
  },
  {
    id: "medication",
    label: "Medication management",
    description: "See a psychiatric prescriber to start, adjust or review medication.",
  },
] as const;

export type AppointmentType = (typeof APPOINTMENT_TYPES)[number]["id"];
export const APPOINTMENT_TYPE_IDS = APPOINTMENT_TYPES.map((a) => a.id) as [
  AppointmentType,
  ...AppointmentType[],
];

// ── Clinical needs / specialties ────────────────────────────────────────────

/** `patientLabel` is how the intake asks about it, in plain and gentle words. */
export const SPECIALTIES = [
  { id: "anxiety", label: "Anxiety", patientLabel: "Feeling anxious, worried or on edge" },
  { id: "depression", label: "Depression", patientLabel: "Feeling low, empty or unmotivated" },
  { id: "postpartum", label: "Postpartum", patientLabel: "Adjusting after having a baby" },
  { id: "pregnancy", label: "Pregnancy", patientLabel: "Emotional health during pregnancy" },
  {
    id: "infertility",
    label: "Infertility & IVF",
    patientLabel: "Trying to conceive, IVF or fertility stress",
  },
  {
    id: "pregnancy_loss",
    label: "Pregnancy loss",
    patientLabel: "Miscarriage, stillbirth or pregnancy loss",
  },
  {
    id: "birth_trauma",
    label: "Birth trauma",
    patientLabel: "A difficult or frightening birth experience",
  },
  { id: "trauma", label: "Trauma & PTSD", patientLabel: "Past trauma that still affects you" },
  { id: "ocd", label: "OCD", patientLabel: "Intrusive thoughts or compulsions" },
  {
    id: "menopause",
    label: "Perimenopause & menopause",
    patientLabel: "Mood changes around menopause",
  },
  { id: "grief", label: "Grief & loss", patientLabel: "Grieving someone or something" },
  {
    id: "life_transitions",
    label: "Life transitions",
    patientLabel: "A big change at work, home or in life",
  },
  { id: "parenting", label: "Parenting stress", patientLabel: "Stress or burnout as a parent" },
  { id: "couples", label: "Couples therapy", patientLabel: "Relationship or couples support" },
  { id: "adhd", label: "ADHD", patientLabel: "Focus, attention or ADHD" },
] as const;

export type Specialty = (typeof SPECIALTIES)[number]["id"];
export const SPECIALTY_IDS = SPECIALTIES.map((s) => s.id) as [Specialty, ...Specialty[]];

/** Needs grouped as perinatal: used by the clinical depth feature (perinatal certification). */
export const PERINATAL_SPECIALTIES: readonly Specialty[] = [
  "postpartum",
  "pregnancy",
  "infertility",
  "pregnancy_loss",
  "birth_trauma",
];

// ── Time slots ──────────────────────────────────────────────────────────────

/** Hours are in the patient's local time (= the state's timezone). End hour is exclusive. */
export const TIME_SLOTS = [
  {
    id: "morning",
    label: "Mornings",
    hint: "8am – 12pm",
    startHour: 8,
    endHour: 12,
    weekend: false,
  },
  {
    id: "afternoon",
    label: "Afternoons",
    hint: "12pm – 5pm",
    startHour: 12,
    endHour: 17,
    weekend: false,
  },
  {
    id: "evening",
    label: "Evenings",
    hint: "5pm – 9pm",
    startHour: 17,
    endHour: 21,
    weekend: false,
  },
  { id: "weekend", label: "Weekends", hint: "Sat & Sun", startHour: 8, endHour: 21, weekend: true },
] as const;

export type TimeSlot = (typeof TIME_SLOTS)[number]["id"];
export const TIME_SLOT_IDS = TIME_SLOTS.map((t) => t.id) as [TimeSlot, ...TimeSlot[]];

// ── Urgency ─────────────────────────────────────────────────────────────────

export const URGENCY_LEVELS = [
  {
    id: "immediate",
    label: "As soon as possible",
    description: "I'd like to talk to someone in the next day or two.",
  },
  {
    id: "flexible",
    label: "I'm flexible",
    description: "Finding the right fit matters more than speed.",
  },
] as const;

export type UrgencyLevel = (typeof URGENCY_LEVELS)[number]["id"];
export const URGENCY_LEVEL_IDS = URGENCY_LEVELS.map((u) => u.id) as [
  UrgencyLevel,
  ...UrgencyLevel[],
];

// ── Clinician attributes ────────────────────────────────────────────────────

export const CREDENTIALS = [
  { id: "LCSW", label: "Licensed Clinical Social Worker", role: "therapist" },
  { id: "LMFT", label: "Licensed Marriage & Family Therapist", role: "therapist" },
  { id: "LPC", label: "Licensed Professional Counselor", role: "therapist" },
  { id: "PsyD", label: "Doctor of Psychology", role: "therapist" },
  { id: "PMHNP-BC", label: "Psychiatric Mental Health Nurse Practitioner", role: "prescriber" },
  { id: "MD", label: "Psychiatrist (MD)", role: "prescriber" },
] as const;

export type Credential = (typeof CREDENTIALS)[number]["id"];
export const CREDENTIAL_IDS = CREDENTIALS.map((c) => c.id) as [Credential, ...Credential[]];

export const CLINICIAN_ROLES = ["therapist", "prescriber"] as const;
export type ClinicianRole = (typeof CLINICIAN_ROLES)[number];

/** Which appointment type each role can serve. */
export const ROLE_FOR_APPOINTMENT: Record<AppointmentType, ClinicianRole> = {
  therapy: "therapist",
  medication: "prescriber",
};

/** Deeper compatibility signals: the brief's "Clinical Match Score (future)". */
export const APPROACH_TAGS = [
  { id: "perinatal_certified", label: "Perinatal mental health certified (PMH-C)" },
  { id: "trauma_informed", label: "Trauma-informed" },
  { id: "lgbtq_affirming", label: "LGBTQ+ affirming" },
  { id: "culturally_responsive", label: "Culturally responsive care" },
] as const;

export type ApproachTag = (typeof APPROACH_TAGS)[number]["id"];
export const APPROACH_TAG_IDS = APPROACH_TAGS.map((a) => a.id) as [ApproachTag, ...ApproachTag[]];

// ── Lookup helpers ──────────────────────────────────────────────────────────

type Labeled = { readonly id: string; readonly label: string };

/** Returns the human label for an id from any vocabulary list. */
export function labelOf(list: readonly Labeled[], id: string): string {
  return list.find((item) => item.id === id)?.label ?? id;
}
