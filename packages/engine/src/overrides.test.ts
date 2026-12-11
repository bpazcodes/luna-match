/** Operator override rules and continuity of care. */
import { describe, expect, it } from "vitest";
import { ids, makeClinician, makeOverride, match, slotIn } from "./test-fixtures";

describe("override rules", () => {
  it("exclude removes a clinician and logs the override", () => {
    const a = makeClinician();
    const b = makeClinician();
    const exclude = makeOverride({ type: "exclude", clinician_id: a.id, reason: "On leave" });
    const out = match([a, b], { overrides: [exclude] });
    expect(ids(out)).toEqual([b.id]);
    expect(out.overrides_applied).toEqual([{ override_id: exclude.id, clinician_id: a.id }]);
    expect(out.evaluations.find((e) => e.clinician_id === a.id)?.exclusion_reason).toBe(
      "override_excluded",
    );
  });

  it("pause_new_matches stops new matches", () => {
    const a = makeClinician();
    const out = match([a], {
      overrides: [makeOverride({ type: "pause_new_matches", clinician_id: a.id })],
    });
    expect(out.results).toEqual([]);
    expect(out.evaluations[0]?.exclusion_reason).toBe("override_paused");
  });

  it("boost lifts a clinician by its points, and is logged", () => {
    // Equal fit; without the boost the tie-break (lower id) would put `first` on top.
    const first = makeClinician();
    const boosted = makeClinician();
    const out = match([first, boosted], {
      overrides: [makeOverride({ type: "boost", clinician_id: boosted.id, boost_points: 3 })],
    });
    expect(ids(out)[0]).toBe(boosted.id);
    const evaluation = out.evaluations.find((e) => e.clinician_id === boosted.id);
    expect(evaluation?.override_boost).toBe(3);
    expect(evaluation?.reason_codes).toContain("OVERRIDE_BOOST");
    // The patient-facing score is not inflated by the boost.
    expect(out.results[0]?.score).toBe(out.results[1]?.score);
  });

  it("caps combined boosts at 5 points", () => {
    const a = makeClinician();
    const out = match([a], {
      overrides: [
        makeOverride({ id: "b1", type: "boost", clinician_id: a.id, boost_points: 5 }),
        makeOverride({ id: "b2", type: "boost", clinician_id: a.id, boost_points: 5 }),
      ],
    });
    expect(out.evaluations[0]?.override_boost).toBe(5);
  });

  it("ignores expired overrides", () => {
    const a = makeClinician();
    const expired = makeOverride({
      type: "exclude",
      clinician_id: a.id,
      expires_at: "2026-12-10T00:00:00Z",
    });
    expect(ids(match([a], { overrides: [expired] }))).toEqual([a.id]);
  });

  it("only applies scoped overrides inside their scope", () => {
    const a = makeClinician({ licensed_states: ["NY", "CA"] });
    const caOnly = makeOverride({ type: "exclude", clinician_id: a.id, scope: { states: ["CA"] } });
    expect(ids(match([a], { overrides: [caOnly] }))).toEqual([a.id]);
    expect(ids(match([a], { overrides: [caOnly], intake: { state: "CA" } }))).toEqual([]);
  });
});

describe("continuity of care", () => {
  it("re-match never shows the current or declined clinicians", () => {
    const current = makeClinician();
    const declined = makeClinician();
    const fresh = makeClinician();
    const out = match([current, declined, fresh], {
      context: { exclude_clinician_ids: [current.id, declined.id] },
    });
    expect(ids(out)).toEqual([fresh.id]);
    expect(
      out.evaluations.filter((e) => e.exclusion_reason === "continuity_excluded"),
    ).toHaveLength(2);
  });

  it("keeps a returning patient's clinician first when still eligible", () => {
    const current = makeClinician({ active_patients: 18 });
    const others = [makeClinician(), makeClinician()];
    const out = match([...others, current], {
      availability: { [current.id]: slotIn(120) },
      context: { pinned_clinician_id: current.id },
    });
    expect(ids(out)[0]).toBe(current.id);
    expect(out.evaluations.find((e) => e.clinician_id === current.id)?.reason_codes).toContain(
      "CONTINUITY_OF_CARE",
    );
  });
});
