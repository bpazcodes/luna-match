/** Fallbacks: the relaxation ladder and what the patient is told. */
import { describe, expect, it } from "vitest";
import { ids, makeClinician, match, slotIn } from "./test-fixtures";

describe("relaxation ladder", () => {
  it("shows only full matches when there are enough of them", () => {
    const full = [makeClinician(), makeClinician(), makeClinician()];
    const outOfNetwork = makeClinician({ insurances: ["cigna"] });
    const out = match([...full, outOfNetwork]);
    expect(ids(out)).toEqual(full.map((c) => c.id));
    expect(out.relaxations).toEqual([]);
  });

  it("relaxes language last and says so, keeping the full match first", () => {
    const portuguese = makeClinician({ languages: ["english", "portuguese"] });
    const others = [makeClinician(), makeClinician(), makeClinician()];
    const out = match([...others, portuguese], {
      intake: { language: "portuguese" },
      availability: { [portuguese.id]: slotIn(100) }, // worse availability, still first
    });
    expect(ids(out)[0]).toBe(portuguese.id);
    expect(out.results[0]?.match_type).toBe("full");
    expect(out.results.slice(1).every((r) => r.match_type === "close")).toBe(true);
    expect(out.results[1]?.differences).toContain("Doesn't speak Portuguese");
    expect(out.relaxations.map((r) => r.preference)).toEqual(["language"]);
    expect(out.relaxations[0]?.message).toMatch(/speak Portuguese/);
  });

  it("relaxes softer preferences before harder ones", () => {
    // Gender can't be met; language can. Relaxing gender alone must be enough.
    const women = [makeClinician(), makeClinician(), makeClinician()];
    const englishOnlyMan = makeClinician({ gender: "male", pronouns: "he/him" });
    const out = match([...women, englishOnlyMan], { intake: { gender_preference: "male" } });
    expect(out.relaxations.map((r) => r.preference)).toEqual(["gender"]);
    expect(ids(out)[0]).toBe(englishOnlyMan.id);
  });

  it("ranks clinicians who miss a softer preference above those who miss a harder one", () => {
    // Patient speaks Portuguese and has Aetna. Language is relaxed after insurance,
    // so the out-of-network Portuguese speaker must rank above in-network English speakers.
    const portugueseOutOfNetwork = makeClinician({
      languages: ["english", "portuguese"],
      insurances: ["cigna"],
    });
    const englishInNetwork = [makeClinician(), makeClinician(), makeClinician()];
    const out = match([...englishInNetwork, portugueseOutOfNetwork], {
      intake: { language: "portuguese" },
      availability: { [portugueseOutOfNetwork.id]: slotIn(150) },
    });
    expect(ids(out)[0]).toBe(portugueseOutOfNetwork.id);
    expect(out.results[0]?.score).toBeLessThan(out.results[1]?.score ?? 0);
    expect(out.relaxations.map((r) => r.preference)).toEqual(["insurance", "language"]);
  });

  it("only reports relaxations that actually let someone in", () => {
    const outOfNetwork = [
      makeClinician({ insurances: ["cigna"] }),
      makeClinician({ insurances: ["cigna"] }),
      makeClinician({ insurances: ["cigna"] }),
    ];
    const out = match(outOfNetwork, { intake: { preferred_time_slots: ["evening"] } });
    // The ladder walks time_slots → gender → specialty → insurance. Gender and specialty
    // were not stated, so they let nobody in and are not reported. Nobody has evening
    // openings or takes Aetna, so those two are reported.
    expect(out.relaxations.map((r) => r.preference)).toEqual(["time_slots", "insurance"]);
    expect(out.results).toHaveLength(3);
  });

  describe("result groups (section headings)", () => {
    it("puts full matches under one heading", () => {
      const out = match([makeClinician(), makeClinician(), makeClinician()]);
      expect(new Set(out.results.map((r) => r.group.label))).toEqual(
        new Set(["Best matches for you"]),
      );
    });

    it("names what sets each close group apart, offers first", () => {
      // Portuguese + Aetna patient: one out-of-network Portuguese speaker, three in-network English speakers.
      const portuguese = makeClinician({
        languages: ["english", "portuguese"],
        insurances: ["cigna"],
      });
      const english = [makeClinician(), makeClinician(), makeClinician()];
      const out = match([...english, portuguese], { intake: { language: "portuguese" } });
      expect(out.results.map((r) => r.group.label)).toEqual([
        "Speak Portuguese · out-of-network",
        "In-network · don't speak Portuguese",
        "In-network · don't speak Portuguese",
        "In-network · don't speak Portuguese",
      ]);
      expect(out.results[1]?.group.key).toBe(out.results[3]?.group.key);
    });

    it("leads with 'Close matches' when a group only misses something", () => {
      const evening = makeClinician();
      const others = [makeClinician(), makeClinician()];
      const out = match([evening, ...others], {
        intake: { preferred_time_slots: ["evening"] },
        availability: { [evening.id]: slotIn(48, ["evening"]) },
      });
      expect(out.results.map((r) => r.group.label)).toEqual([
        "Best matches for you",
        "Close matches · other times",
        "Close matches · other times",
      ]);
    });

    it("labels a returning patient's clinician on its own", () => {
      const current = makeClinician({ insurances: ["cigna"] });
      const out = match([current, makeClinician()], {
        context: { pinned_clinician_id: current.id },
      });
      expect(out.results[0]?.group).toEqual({ key: "current", label: "Your current clinician" });
    });
  });
});
