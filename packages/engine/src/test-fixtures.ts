/** Small builders that keep the tests readable. Not exported from the package. */
import {
  type AvailabilitySnapshot,
  type Clinician,
  DEFAULT_ENGINE_CONFIG,
  type EngineConfig,
  type Override,
  type PatientIntakeInput,
  PatientIntakeSchema,
  type TimeSlot,
} from "@luna/shared";
import { type MatchContext, runMatch } from "./match";

/** Monday Dec 14, 2026, 10:00 AM in New York. */
export const AS_OF = "2026-12-14T15:00:00Z";

export function hoursFromNow(hours: number): string {
  return Temporal.Instant.from(AS_OF)
    .add({ minutes: Math.round(hours * 60) })
    .toString();
}

let counter = 100;
export function makeClinician(overrides: Partial<Clinician> = {}): Clinician {
  counter += 1;
  return {
    id: `clin_${counter}`,
    full_name: `Test Clinician ${counter}`,
    pronouns: "she/her",
    gender: "female",
    credentials: "LCSW",
    role: "therapist",
    appointment_types: ["therapy"],
    licensed_states: ["NY"],
    languages: ["english"],
    specialties: ["anxiety", "depression"],
    approach_tags: [],
    insurances: ["aetna"],
    timezone: "America/New_York",
    years_experience: 5,
    bio: "Test bio.",
    max_active_patients: 20,
    active_patients: 10,
    matches_last_7d: 3,
    accepting_new_patients: true,
    schedule: [{ day: 1, start: "09:00", end: "17:00" }],
    ...overrides,
  };
}

export function makePrescriber(overrides: Partial<Clinician> = {}): Clinician {
  return makeClinician({
    credentials: "PMHNP-BC",
    role: "prescriber",
    appointment_types: ["medication"],
    max_active_patients: 80,
    active_patients: 40,
    ...overrides,
  });
}

export function makeIntake(overrides: Partial<PatientIntakeInput> = {}) {
  return PatientIntakeSchema.parse({
    state: "NY",
    insurance_provider: "aetna",
    appointment_type: "therapy",
    ...overrides,
  });
}

/** Availability for one clinician: next opening in `hours` (null = none) and open windows. */
export function slotIn(hours: number | null, windows: TimeSlot[] = []) {
  return {
    next_available_at: hours === null ? null : hoursFromNow(hours),
    open_time_slots: windows,
  };
}

export function withConfig(change: (config: EngineConfig) => void): EngineConfig {
  const config = structuredClone(DEFAULT_ENGINE_CONFIG);
  change(config);
  return config;
}

export function makeOverride(
  overrides: Partial<Override> & Pick<Override, "type" | "clinician_id">,
): Override {
  return {
    id: `ovr_${overrides.clinician_id}_${overrides.type}`,
    scope: {},
    reason: "Test override",
    created_by: "ops@test",
    created_at: "2026-12-01T00:00:00Z",
    expires_at: null,
    ...overrides,
  };
}

/** Runs a match with sensible defaults: every clinician available in 48h unless given. */
export function match(
  clinicians: Clinician[],
  options: {
    intake?: Partial<PatientIntakeInput>;
    availability?: AvailabilitySnapshot;
    config?: EngineConfig;
    overrides?: Override[];
    context?: MatchContext;
  } = {},
) {
  const availability: AvailabilitySnapshot = {};
  for (const c of clinicians) availability[c.id] = options.availability?.[c.id] ?? slotIn(48);
  return runMatch({
    intake: makeIntake(options.intake),
    clinicians,
    availability,
    config: options.config ?? DEFAULT_ENGINE_CONFIG,
    overrides: options.overrides,
    context: options.context,
    as_of: AS_OF,
  });
}

export const ids = (output: ReturnType<typeof match>) => output.results.map((r) => r.clinician_id);
