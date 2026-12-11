/**
 * Worked examples: runs demo scenarios against the real roster and prints how each
 * result was scored. Used for review and for the docs.
 *
 *   pnpm demo:match
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAvailabilitySnapshot, expandSchedule, runMatch, stateTimezone } from "@luna/engine";
import {
  ClinicianListSchema,
  DEFAULT_ENGINE_CONFIG,
  FEATURE_IDS,
  type PatientIntakeInput,
  PatientIntakeSchema,
} from "@luna/shared";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const roster = ClinicianListSchema.parse(
  JSON.parse(readFileSync(resolve(root, "data/clinicians.json"), "utf8")),
);

/** Monday Dec 14, 2026, 10:00 AM New York. Fixed so the examples are reproducible. */
const AS_OF = "2026-12-14T15:00:00Z";
const slots = roster
  .flatMap((c) => expandSchedule(c, AS_OF, 14))
  .map((s, i) => (i % 3 === 0 ? { ...s, status: "booked" as const } : s));

const SCENARIOS: { title: string; intake: PatientIntakeInput }[] = [
  {
    title: "New mom in Texas, Spanish, BCBS, evenings, flexible",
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
    title: "Same patient, but urgent",
    intake: {
      state: "TX",
      language: "spanish",
      insurance_provider: "bcbs",
      appointment_type: "therapy",
      clinical_needs: ["postpartum", "anxiety"],
      preferred_time_slots: ["evening"],
      urgency_level: "immediate",
    },
  },
  {
    title: "Portuguese speaker in Florida, Aetna, prefers a woman (relaxation)",
    intake: {
      state: "FL",
      language: "portuguese",
      insurance_provider: "aetna",
      appointment_type: "therapy",
      gender_preference: "female",
      clinical_needs: ["pregnancy_loss"],
    },
  },
  {
    title: "Medication in Alaska (supply gap)",
    intake: { state: "AK", insurance_provider: "aetna", appointment_type: "medication" },
  },
];

const pad = (text: string | number, width: number) => String(text).padEnd(width);
const short: Record<string, string> = {
  availability: "Avail",
  insurance: "Ins",
  specialty: "Spec",
  language: "Lang",
  gender: "Gend",
  time_slots: "Time",
  clinical_depth: "Depth",
};

for (const scenario of SCENARIOS) {
  const intake = PatientIntakeSchema.parse(scenario.intake);
  const availability = buildAvailabilitySnapshot(
    roster.map((c) => c.id),
    slots,
    AS_OF,
    stateTimezone(intake.state),
  );
  const out = runMatch({
    intake,
    clinicians: roster,
    availability,
    config: DEFAULT_ENGINE_CONFIG,
    as_of: AS_OF,
  });
  const eligible = out.evaluations.filter((e) => e.eligible).length;

  console.log(`\n━━ ${scenario.title}`);
  console.log(
    `   ${eligible} eligible of ${roster.length} · weights: ${intake.urgency_level} · crisis resources: ${out.show_crisis_resources ? "yes" : "no"}`,
  );
  if (out.supply_gap) {
    console.log(
      "   → Supply gap: no clinician can serve this. Route to a Care Navigator + waitlist.",
    );
    continue;
  }
  for (const r of out.relaxations) console.log(`   Relaxed ${r.preference}: ${r.message}`);

  console.log(
    `\n   ${pad("#", 3)}${pad("Clinician", 24)}${pad("Score", 7)}${pad("Type", 7)}${FEATURE_IDS.filter(
      (f) => f !== "clinical_depth",
    )
      .map((f) => pad(short[f] ?? f, 6))
      .join("")}${pad("Load", 7)}Rank score`,
  );
  for (const result of out.results) {
    const e = out.evaluations.find((x) => x.clinician_id === result.clinician_id);
    const cells = FEATURE_IDS.filter((f) => f !== "clinical_depth")
      .map((f) => {
        const feature = e?.features?.[f];
        return pad(feature?.applies ? feature.score.toFixed(2) : "—", 6);
      })
      .join("");
    const nudge = e?.load_nudge ?? 0;
    console.log(
      `   ${pad(result.rank, 3)}${pad(result.full_name, 24)}${pad(result.score, 7)}${pad(result.match_type, 7)}${cells}${pad((nudge >= 0 ? "+" : "") + nudge.toFixed(2), 7)}${e?.rank_score}`,
    );
  }
  const top = out.results[0];
  if (top) {
    console.log(`\n   Top match explanation: ${top.explanation}`);
    if (top.differences.length) console.log(`   Differences: ${top.differences.join("; ")}`);
  }
}
