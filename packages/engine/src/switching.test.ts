/** Brief: "Switching Clinicians – Controlled Flow". */
import { describe, expect, it } from "vitest";
import { decideSwitch, escalationFor } from "./switching";

const happy = { rating: 5, continue_with_clinician: "yes", reasons: [] } as const;
const unsure = { rating: 3, continue_with_clinician: "unsure", reasons: [] } as const;
const unhappy = { rating: 2, continue_with_clinician: "no", reasons: ["not_heard"] } as const;
const unsafe = { rating: 1, continue_with_clinician: "no", reasons: ["felt_unsafe"] } as const;

describe("switching rules", () => {
  it("continues when the session went well", () => {
    expect(decideSwitch([happy])).toBe("continue");
  });

  it("encourages a second session when feedback is unclear", () => {
    expect(decideSwitch([unsure])).toBe("encourage_second_session");
  });

  it("encourages a second session after a first bad session", () => {
    expect(decideSwitch([unhappy])).toBe("encourage_second_session");
  });

  it("unlocks re-matching only after consistent dissatisfaction", () => {
    expect(decideSwitch([unhappy, unhappy])).toBe("rematch_unlocked");
    expect(decideSwitch([unsure, unhappy])).toBe("rematch_unlocked");
  });

  it("does not unlock re-matching if the previous session was good", () => {
    expect(decideSwitch([happy, unhappy])).toBe("encourage_second_session");
  });

  it("switches immediately when the patient felt unsafe (safety exception)", () => {
    expect(decideSwitch([unsafe])).toBe("urgent_rematch");
  });

  it("alerts Care Navigation for re-matches, urgently for safety", () => {
    expect(escalationFor("urgent_rematch")).toBe("urgent");
    expect(escalationFor("rematch_unlocked")).toBe("normal");
    expect(escalationFor("encourage_second_session")).toBeNull();
    expect(escalationFor("continue")).toBeNull();
  });
});
