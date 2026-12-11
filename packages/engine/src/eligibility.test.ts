/** Hard filters: never relaxed, whatever the score. */
import { DEFAULT_ENGINE_CONFIG } from "@luna/shared";
import { describe, expect, it } from "vitest";
import { runMatch } from "./match";
import {
  AS_OF,
  ids,
  makeClinician,
  makeIntake,
  makePrescriber,
  match,
  slotIn,
} from "./test-fixtures";

describe("eligibility (hard filters)", () => {
  it("only returns clinicians licensed in the patient's state", () => {
    const inState = makeClinician({ licensed_states: ["NY"] });
    const perfectButUnlicensed = makeClinician({ licensed_states: ["NJ"] });
    const out = match([inState, perfectButUnlicensed], {
      availability: { [perfectButUnlicensed.id]: slotIn(0.5) },
    });
    expect(ids(out)).toEqual([inState.id]);
    expect(out.evaluations.find((e) => e.clinician_id === perfectButUnlicensed.id)).toMatchObject({
      eligible: false,
      exclusion_reason: "not_licensed_in_state",
    });
  });

  it("matches therapy to therapists and medication to prescribers", () => {
    const therapist = makeClinician();
    const prescriber = makePrescriber();
    expect(ids(match([therapist, prescriber]))).toEqual([therapist.id]);
    expect(
      ids(match([therapist, prescriber], { intake: { appointment_type: "medication" } })),
    ).toEqual([prescriber.id]);
  });

  it("ignores clinical needs for medication, even if a client sends them", () => {
    const prescriber = makePrescriber({ specialties: ["adhd"] });
    // Bypass schema parsing on purpose: the engine must defend itself too.
    const raw = {
      ...makeIntake({ appointment_type: "medication" }),
      clinical_needs: ["postpartum" as const],
    };
    const out = runMatch({
      intake: raw,
      clinicians: [prescriber],
      availability: { [prescriber.id]: slotIn(24) },
      config: DEFAULT_ENGINE_CONFIG,
      as_of: AS_OF,
    });
    expect(out.results).toHaveLength(1);
    expect(out.results[0]?.match_type).toBe("full");
    expect(out.evaluations[0]?.features?.specialty.applies).toBe(false);
  });

  it("excludes clinicians who are at capacity or not accepting new patients", () => {
    const open = makeClinician();
    const full = makeClinician({ active_patients: 20, max_active_patients: 20 });
    const paused = makeClinician({ accepting_new_patients: false });
    const out = match([open, full, paused]);
    expect(ids(out)).toEqual([open.id]);
    const reasons = Object.fromEntries(
      out.evaluations.map((e) => [e.clinician_id, e.exclusion_reason]),
    );
    expect(reasons[full.id]).toBe("at_capacity");
    expect(reasons[paused.id]).toBe("not_accepting_new_patients");
  });

  it("flags a supply gap when nobody can serve the state and appointment type", () => {
    const out = match([makeClinician()], { intake: { appointment_type: "medication" } });
    expect(out.results).toEqual([]);
    expect(out.supply_gap).toBe(true);
  });

  it("does not flag a supply gap when results exist", () => {
    expect(match([makeClinician()]).supply_gap).toBe(false);
  });
});
