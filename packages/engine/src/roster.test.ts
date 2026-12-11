/**
 * Smoke test against the real mock roster (data/clinicians.json) with a calendar
 * generated from each clinician's weekly schedule. Checks invariants, not exact ranks.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ClinicianListSchema,
  DEFAULT_ENGINE_CONFIG,
  type PatientIntakeInput,
  PatientIntakeSchema,
  ROLE_FOR_APPOINTMENT,
} from "@luna/shared";
import { describe, expect, it } from "vitest";
import { buildAvailabilitySnapshot, expandSchedule } from "./availability";
import { stateTimezone } from "./explain";
import { runMatch } from "./match";
import { AS_OF } from "./test-fixtures";

const roster = ClinicianListSchema.parse(
  JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../data/clinicians.json"), "utf8")),
);
// Every third slot is booked so calendars look realistic.
const slots = roster
  .flatMap((c) => expandSchedule(c, AS_OF, 14))
  .map((s, i) => (i % 3 === 0 ? { ...s, status: "booked" as const } : s));

function run(input: PatientIntakeInput) {
  const intake = PatientIntakeSchema.parse(input);
  const availability = buildAvailabilitySnapshot(
    roster.map((c) => c.id),
    slots,
    AS_OF,
    stateTimezone(intake.state),
  );
  return {
    intake,
    out: runMatch({
      intake,
      clinicians: roster,
      availability,
      config: DEFAULT_ENGINE_CONFIG,
      as_of: AS_OF,
    }),
  };
}

const scenarios: PatientIntakeInput[] = [
  {
    state: "TX",
    language: "spanish",
    insurance_provider: "bcbs",
    appointment_type: "therapy",
    clinical_needs: ["postpartum", "anxiety"],
    preferred_time_slots: ["evening"],
  },
  {
    state: "NY",
    insurance_provider: "fidelis_care",
    appointment_type: "therapy",
    clinical_needs: ["infertility"],
    urgency_level: "immediate",
  },
  {
    state: "FL",
    language: "portuguese",
    insurance_provider: "aetna",
    appointment_type: "therapy",
    gender_preference: "female",
  },
  {
    state: "CA",
    insurance_provider: "self_pay",
    appointment_type: "medication",
    urgency_level: "immediate",
  },
  {
    state: "DC",
    insurance_provider: "carefirst",
    appointment_type: "therapy",
    preferred_time_slots: ["weekend"],
  },
  {
    state: "IL",
    insurance_provider: "medicaid",
    appointment_type: "therapy",
    gender_preference: "male",
  },
];

describe("real roster scenarios", () => {
  it.each(scenarios.map((s) => [`${s.state} ${s.appointment_type}`, s] as const))(
    "%s: every result is legal, eligible and well-formed",
    (_, scenario) => {
      const { intake, out } = run(scenario);
      expect(out.results.length).toBeGreaterThan(0);
      expect(out.results.length).toBeLessThanOrEqual(DEFAULT_ENGINE_CONFIG.max_results);
      for (const result of out.results) {
        const clinician = roster.find((c) => c.id === result.clinician_id);
        expect(clinician?.licensed_states).toContain(intake.state);
        expect(clinician?.role).toBe(ROLE_FOR_APPOINTMENT[intake.appointment_type]);
        expect(clinician?.accepting_new_patients).toBe(true);
        expect(result.score).toBeGreaterThanOrEqual(0);
        expect(result.score).toBeLessThanOrEqual(100);
        expect(result.explanation.length).toBeGreaterThan(10);
      }
      // Full matches always come before close matches.
      const types = out.results.map((r) => r.match_type);
      expect(types).toEqual([...types].sort((a, b) => (a === b ? 0 : a === "full" ? -1 : 1)));
    },
  );

  it("routes medication in Alaska to Care Navigation (deliberate supply gap)", () => {
    const { out } = run({
      state: "AK",
      insurance_provider: "aetna",
      appointment_type: "medication",
    });
    expect(out.supply_gap).toBe(true);
    expect(out.results).toEqual([]);
  });

  it("evaluates every clinician exactly once", () => {
    const { out } = run(scenarios[0] as PatientIntakeInput);
    expect(out.evaluations).toHaveLength(roster.length);
  });
});
