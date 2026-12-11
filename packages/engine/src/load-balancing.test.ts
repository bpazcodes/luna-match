/** Load balancing (medium priority) and the patient-first guardrail. */
import { DEFAULT_ENGINE_CONFIG, type Specialty } from "@luna/shared";
import { describe, expect, it } from "vitest";
import { loadNudge, utilization } from "./scoring";
import { ids, makeClinician, match, slotIn, withConfig } from "./test-fixtures";

describe("load balancing", () => {
  it("sends equally good fits to the less busy clinician", () => {
    const busy = makeClinician({ active_patients: 19, matches_last_7d: 6 });
    const quiet = makeClinician({ active_patients: 4, matches_last_7d: 0 });
    const out = match([busy, quiet]);
    expect(out.results[0]?.score).toBe(out.results[1]?.score); // same patient-facing fit
    expect(ids(out)).toEqual([quiet.id, busy.id]);
  });

  it("measures utilization from caseload (60%) and this week's new matches (40%)", () => {
    const c = makeClinician({ active_patients: 10, max_active_patients: 20, matches_last_7d: 3 });
    // 0.6 × 10/20 + 0.4 × 3/6 = 0.5
    expect(utilization(c, DEFAULT_ENGINE_CONFIG)).toBeCloseTo(0.5);
    expect(loadNudge(c, DEFAULT_ENGINE_CONFIG)).toBeCloseTo(0);
  });

  it("never moves anyone by more than ±max_nudge_points", () => {
    const idle = makeClinician({ active_patients: 0, matches_last_7d: 0 });
    const full = makeClinician({
      active_patients: 19,
      max_active_patients: 19,
      matches_last_7d: 30,
    });
    expect(loadNudge(idle, DEFAULT_ENGINE_CONFIG)).toBeCloseTo(2.5);
    expect(loadNudge(full, DEFAULT_ENGINE_CONFIG)).toBeCloseTo(-2.5);
  });
});

describe("patient-first guardrail", () => {
  it("keeps a clearly better fit on top even when it is the busiest clinician", () => {
    // Fit 94.4 (opening in 20h) vs 87.0 (opening in 50h): a 7.4-point gap.
    const betterButBusy = makeClinician({ active_patients: 19, matches_last_7d: 12 });
    const weakerButIdle = makeClinician({ active_patients: 0, matches_last_7d: 0 });
    const out = match([weakerButIdle, betterButBusy], {
      availability: { [betterButBusy.id]: slotIn(20), [weakerButIdle.id]: slotIn(50) },
    });
    expect(ids(out)).toEqual([betterButBusy.id, weakerButIdle.id]);
  });

  it("holds across a large random roster: a fit gap above 2 × max nudge is never reversed", () => {
    const needs: Specialty[] = ["anxiety", "postpartum", "trauma", "grief"];
    const random = seeded(42);
    const roster = Array.from({ length: 60 }, () =>
      makeClinician({
        specialties: needs.filter(() => random() < 0.6).concat("depression"),
        insurances: random() < 0.7 ? ["aetna"] : ["cigna"],
        active_patients: Math.floor(random() * 20),
        matches_last_7d: Math.floor(random() * 10),
      }),
    );
    const availability = Object.fromEntries(
      roster.map((c) => [c.id, slotIn(random() < 0.1 ? null : random() * 200, ["morning"])]),
    );
    const config = withConfig((c) => {
      c.max_results = 20;
      c.relaxation.min_full_matches = 20;
    });
    const out = match(roster, { intake: { clinical_needs: needs }, availability, config });

    const ranked = out.evaluations
      .filter((e) => e.rank != null)
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
    const maxGap = 2 * config.load_balancing.max_nudge_points;
    let comparisons = 0;
    for (const [i, higher] of ranked.entries()) {
      for (const lower of ranked.slice(i + 1)) {
        // Different relaxation levels are ordered by level first, so only compare within one.
        if (levelOf(higher.unmet_preferences) !== levelOf(lower.unmet_preferences)) continue;
        comparisons++;
        expect((lower.fit_score ?? 0) - (higher.fit_score ?? 0)).toBeLessThanOrEqual(maxGap);
      }
    }
    expect(comparisons).toBeGreaterThan(50);
  });
});

function levelOf(unmet: readonly string[] = []): number {
  const order: readonly string[] = DEFAULT_ENGINE_CONFIG.relaxation.order;
  return unmet.length === 0 ? 0 : Math.max(...unmet.map((p) => order.indexOf(p))) + 1;
}

function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
