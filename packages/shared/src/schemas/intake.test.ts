import { describe, expect, it } from "vitest";
import { PatientIntakeSchema } from "./intake";

const base = {
  state: "TX",
  insurance_provider: "aetna",
  appointment_type: "therapy",
} as const;

describe("PatientIntakeSchema", () => {
  it("accepts a minimal intake and fills sensible defaults", () => {
    const intake = PatientIntakeSchema.parse(base);
    expect(intake).toMatchObject({
      language: "english",
      gender_preference: "no_preference",
      clinical_needs: [],
      preferred_time_slots: [],
      urgency_level: "flexible",
    });
  });

  it("drops clinical needs when the appointment is medication (brief requirement)", () => {
    const intake = PatientIntakeSchema.parse({
      ...base,
      appointment_type: "medication",
      clinical_needs: ["anxiety", "postpartum"],
    });
    expect(intake.clinical_needs).toEqual([]);
  });

  it("keeps clinical needs for therapy", () => {
    const intake = PatientIntakeSchema.parse({
      ...base,
      clinical_needs: ["anxiety", "postpartum"],
    });
    expect(intake.clinical_needs).toEqual(["anxiety", "postpartum"]);
  });

  it("removes duplicate selections", () => {
    const intake = PatientIntakeSchema.parse({
      ...base,
      clinical_needs: ["anxiety", "anxiety"],
      preferred_time_slots: ["evening", "evening"],
    });
    expect(intake.clinical_needs).toEqual(["anxiety"]);
    expect(intake.preferred_time_slots).toEqual(["evening"]);
  });

  it("rejects states LunaJoy does not serve", () => {
    expect(PatientIntakeSchema.safeParse({ ...base, state: "OH" }).success).toBe(false);
  });

  it("rejects a state-specific plan outside its state", () => {
    const result = PatientIntakeSchema.safeParse({ ...base, insurance_provider: "fidelis_care" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["insurance_provider"]);
  });

  it("accepts a state-specific plan in its state", () => {
    const result = PatientIntakeSchema.safeParse({
      ...base,
      state: "NY",
      insurance_provider: "fidelis_care",
    });
    expect(result.success).toBe(true);
  });

  it("accepts self-pay anywhere", () => {
    expect(PatientIntakeSchema.safeParse({ ...base, insurance_provider: "self_pay" }).success).toBe(
      true,
    );
  });

  it("rejects unknown values", () => {
    expect(PatientIntakeSchema.safeParse({ ...base, language: "klingon" }).success).toBe(false);
    expect(PatientIntakeSchema.safeParse({ ...base, urgency_level: "someday" }).success).toBe(
      false,
    );
  });
});
