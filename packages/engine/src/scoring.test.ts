/** Feature scores, the fit formula and the urgency profiles. */
import { describe, expect, it } from "vitest";
import { ids, makeClinician, match, slotIn, withConfig } from "./test-fixtures";

describe("availability (high priority)", () => {
  const within1h = makeClinician();
  const within24h = makeClinician();
  const within72h = makeClinician();
  const within7d = makeClinician();
  const none = makeClinician();
  const out = match([none, within7d, within72h, within24h, within1h], {
    availability: {
      [within1h.id]: slotIn(0.5),
      [within24h.id]: slotIn(10),
      [within72h.id]: slotIn(50),
      [within7d.id]: slotIn(120),
      [none.id]: slotIn(null),
    },
  });

  it("ranks sooner availability higher, with real-time (≤1h) on top", () => {
    expect(ids(out)).toEqual([within1h.id, within24h.id, within72h.id, within7d.id, none.id]);
  });

  it("reports available=true only for openings within 72 hours", () => {
    expect(out.results.map((r) => r.available)).toEqual([true, true, true, false, false]);
  });

  it("scores the tiers 1.0 / 0.85 / 0.65 / 0.30 / 0", () => {
    const scoreOf = (id: string) =>
      out.evaluations.find((e) => e.clinician_id === id)?.features?.availability.score;
    expect([within1h, within24h, within72h, within7d, none].map((c) => scoreOf(c.id))).toEqual([
      1, 0.85, 0.65, 0.3, 0,
    ]);
  });

  it("says 'Available within the hour' for real-time availability", () => {
    expect(out.results[0]?.explanation).toContain("Available within the hour");
  });
});

describe("insurance (high priority)", () => {
  it("prefers in-network clinicians", () => {
    const inNetwork = makeClinician({ insurances: ["aetna"] });
    const outOfNetwork = makeClinician({ insurances: ["cigna"] });
    const out = match([outOfNetwork, inNetwork], {
      availability: { [outOfNetwork.id]: slotIn(0.5), [inNetwork.id]: slotIn(48) },
      config: withConfig((c) => {
        c.relaxation.min_full_matches = 2; // force the out-of-network one to be shown as a close match
      }),
    });
    expect(ids(out)).toEqual([inNetwork.id, outOfNetwork.id]);
    expect(out.results[0]?.in_network).toBe(true);
    expect(out.results[1]).toMatchObject({ in_network: false, match_type: "close" });
  });

  it("is neutral for self-pay patients", () => {
    const a = makeClinician({ insurances: [] });
    const b = makeClinician({ insurances: ["aetna", "cigna"] });
    const out = match([a, b], { intake: { insurance_provider: "self_pay" } });
    expect(out.results.every((r) => r.match_type === "full")).toBe(true);
    expect(out.results[0]?.score).toBe(out.results[1]?.score);
    expect(out.results[0]?.explanation).toContain("Self-pay");
  });
});

describe("patient preferences", () => {
  it("rewards a spoken language match", () => {
    const spanish = makeClinician({ languages: ["english", "spanish"] });
    const english = makeClinician();
    const out = match([english, spanish], {
      intake: { language: "spanish" },
      config: withConfig((c) => {
        c.relaxation.min_full_matches = 2;
      }),
    });
    expect(ids(out)[0]).toBe(spanish.id);
    expect(out.results[0]?.overlapping_attributes.map((o) => o.label)).toContain("Speaks Spanish");
  });

  it("treats 'no gender preference' as neutral", () => {
    const woman = makeClinician({ gender: "female" });
    const man = makeClinician({ gender: "male", pronouns: "he/him" });
    const out = match([woman, man]);
    expect(out.results[0]?.score).toBe(out.results[1]?.score);
  });

  it("scores partial specialty coverage proportionally, and still counts it as a full match", () => {
    const both = makeClinician({ specialties: ["anxiety", "postpartum"] });
    const one = makeClinician({ specialties: ["anxiety"] });
    const out = match([one, both], { intake: { clinical_needs: ["anxiety", "postpartum"] } });
    expect(ids(out)).toEqual([both.id, one.id]);
    const spec = (id: string) =>
      out.evaluations.find((e) => e.clinician_id === id)?.features?.specialty.score;
    expect(spec(both.id)).toBe(1);
    expect(spec(one.id)).toBe(0.5);
    expect(out.results.every((r) => r.match_type === "full")).toBe(true);
  });

  it("rewards openings in the patient's preferred time windows", () => {
    const evenings = makeClinician();
    const mornings = makeClinician();
    const out = match([mornings, evenings], {
      intake: { preferred_time_slots: ["evening"] },
      availability: {
        [evenings.id]: slotIn(48, ["evening"]),
        [mornings.id]: slotIn(48, ["morning"]),
      },
      config: withConfig((c) => {
        c.relaxation.min_full_matches = 2;
      }),
    });
    expect(ids(out)).toEqual([evenings.id, mornings.id]);
    expect(out.results[1]?.differences).toContain("No openings in your preferred times");
  });
});

describe("fit formula: worked example", () => {
  // Patient: NY, Aetna, therapy, needs anxiety + postpartum, prefers evenings and a woman.
  // Clinician: in-network, covers anxiety only, woman, opening in 20h, evening slots.
  const clinician = makeClinician({ specialties: ["anxiety"] });
  const run = (urgency: "flexible" | "immediate") =>
    match([clinician], {
      intake: {
        clinical_needs: ["anxiety", "postpartum"],
        preferred_time_slots: ["evening"],
        gender_preference: "female",
        urgency_level: urgency,
      },
      availability: { [clinician.id]: slotIn(20, ["evening"]) },
    });

  it("flexible: 0.28×0.5 + 0.22×1 + 0.20×0.85 + 0.12×1 + 0.10×1 + 0.08×1 = 0.83 → 83", () => {
    const out = run("flexible");
    expect(out.evaluations[0]?.fit_score).toBe(83);
    expect(out.results[0]?.score).toBe(83);
  });

  it("immediate: 0.16×0.5 + 0.20×1 + 0.38×0.85 + 0.12×1 + 0.06×1 + 0.08×1 = 0.863 → 86", () => {
    const out = run("immediate");
    expect(out.evaluations[0]?.fit_score).toBe(86.3);
    expect(out.results[0]?.score).toBe(86);
  });
});

describe("urgency changes the weights", () => {
  // A covers all 3 needs but the next opening is in ~4 days.
  // B covers 1 of 3 needs but is free within the hour.
  const a = makeClinician({ specialties: ["anxiety", "postpartum", "trauma"] });
  const b = makeClinician({ specialties: ["anxiety"] });
  const run = (urgency: "flexible" | "immediate") =>
    match([a, b], {
      intake: { clinical_needs: ["anxiety", "postpartum", "trauma"], urgency_level: urgency },
      availability: { [a.id]: slotIn(100), [b.id]: slotIn(0.5) },
    });

  it("flexible patients get the better clinical fit first", () => {
    expect(ids(run("flexible"))).toEqual([a.id, b.id]);
  });

  it("immediate patients get the soonest good option first", () => {
    expect(ids(run("immediate"))).toEqual([b.id, a.id]);
  });
});
