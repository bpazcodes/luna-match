/** The output contract from the brief, determinism, safety and the clinical-depth flag. */
import { MatchResultSchema } from "@luna/shared";
import { describe, expect, it } from "vitest";
import { ids, makeClinician, match, slotIn, withConfig } from "./test-fixtures";

describe("output contract (brief)", () => {
  const clinician = makeClinician({
    languages: ["english", "spanish"],
    specialties: ["postpartum"],
  });
  const out = match([clinician], {
    intake: { language: "spanish", clinical_needs: ["postpartum"] },
    availability: { [clinician.id]: slotIn(3) },
  });
  const result = out.results[0];

  it("includes full name, score, explanation, availability and overlapping attributes", () => {
    expect(MatchResultSchema.parse(result)).toBeTruthy();
    expect(result?.full_name).toBe(clinician.full_name);
    expect(result?.score).toBeGreaterThan(0);
    expect(result?.available).toBe(true);
    expect(result?.overlapping_attributes.map((o) => o.attribute)).toEqual(
      expect.arrayContaining(["state", "insurance", "language", "specialty", "availability"]),
    );
  });

  it("explains the match in one readable line", () => {
    expect(result?.explanation).toBe(
      "Licensed in New York · In-network with Aetna · Available today at 1:00 PM · Speaks Spanish · Focuses on postpartum",
    );
  });

  it("keeps backend-only prioritization out of the patient-facing result", () => {
    const keys = Object.keys(result ?? {});
    for (const hidden of ["features", "fit_score", "load_nudge", "override_boost", "rank_score"]) {
      expect(keys).not.toContain(hidden);
    }
  });
});

describe("determinism", () => {
  it("returns identical output for identical input (replayable audit)", () => {
    const roster = [makeClinician(), makeClinician(), makeClinician()];
    expect(match(roster)).toEqual(match(roster));
  });

  it("breaks exact ties by clinician id", () => {
    const a = makeClinician();
    const b = makeClinician();
    expect(ids(match([b, a]))).toEqual([a.id, b.id]);
  });
});

describe("safety", () => {
  it("shows crisis resources when urgency is immediate", () => {
    expect(
      match([makeClinician()], { intake: { urgency_level: "immediate" } }).show_crisis_resources,
    ).toBe(true);
    expect(match([makeClinician()]).show_crisis_resources).toBe(false);
  });
});

describe("clinical depth (optional / future, behind a flag)", () => {
  const certified = makeClinician({
    specialties: ["postpartum"],
    approach_tags: ["perinatal_certified"],
  });
  const notCertified = makeClinician({ specialties: ["postpartum"] });
  const intake = { clinical_needs: ["postpartum" as const] };

  it("has no effect while the flag is off", () => {
    const out = match([notCertified, certified], { intake });
    expect(out.results[0]?.score).toBe(out.results[1]?.score);
  });

  it("favors perinatal-certified clinicians for perinatal needs when on", () => {
    const config = withConfig((c) => {
      c.flags.clinical_depth = true;
    });
    const out = match([notCertified, certified], { intake, config });
    expect(ids(out)[0]).toBe(certified.id);
    expect(out.results[0]?.score).toBeGreaterThan(out.results[1]?.score ?? 100);
  });
});
