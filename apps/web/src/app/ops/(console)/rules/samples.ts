/** Sample patients for the what-if preview. Each one stresses a different part of the rules. */
import type { PatientIntakeInput } from "@luna/shared";

export const SAMPLE_INTAKES: { id: string; label: string; intake: PatientIntakeInput }[] = [
  {
    id: "tx",
    label: "Texas · Spanish · postpartum & anxiety · BCBS · evenings",
    intake: {
      state: "TX",
      language: "spanish",
      insurance_provider: "bcbs",
      appointment_type: "therapy",
      clinical_needs: ["postpartum", "anxiety"],
      preferred_time_slots: ["evening"],
      urgency_level: "flexible",
    },
  },
  {
    id: "fl",
    label: "Florida · Portuguese · pregnancy · Aetna · mornings",
    intake: {
      state: "FL",
      language: "portuguese",
      insurance_provider: "aetna",
      appointment_type: "therapy",
      clinical_needs: ["pregnancy"],
      preferred_time_slots: ["morning"],
      urgency_level: "flexible",
    },
  },
  {
    id: "ny",
    label: "New York · medication · Aetna · as soon as possible",
    intake: {
      state: "NY",
      language: "english",
      insurance_provider: "aetna",
      appointment_type: "medication",
      preferred_time_slots: [],
      urgency_level: "immediate",
    },
  },
  {
    id: "ca",
    label: "California · birth trauma · woman clinician · Cigna · urgent",
    intake: {
      state: "CA",
      language: "english",
      gender_preference: "female",
      insurance_provider: "cigna",
      appointment_type: "therapy",
      clinical_needs: ["birth_trauma", "trauma"],
      preferred_time_slots: ["weekend"],
      urgency_level: "immediate",
    },
  },
];
