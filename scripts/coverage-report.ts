/**
 * Prints a markdown summary of the mock roster: supply per state, languages, insurance.
 *
 *   pnpm report:coverage
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ClinicianListSchema, LANGUAGES, STATES } from "@luna/shared";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const clinicians = ClinicianListSchema.parse(
  JSON.parse(readFileSync(resolve(root, "data/clinicians.json"), "utf8")),
);

const count = (predicate: (c: (typeof clinicians)[number]) => boolean) =>
  clinicians.filter(predicate).length;

console.log(`## Roster: ${clinicians.length} clinicians\n`);
console.log(
  "| State | Therapists | Prescribers | Accepting new | Speak Spanish | Other languages |",
);
console.log("|---|---|---|---|---|---|");
for (const state of STATES) {
  const here = clinicians.filter((c) => c.licensed_states.includes(state.id));
  const others = LANGUAGES.filter((l) => l.id !== "english" && l.id !== "spanish")
    .map((l) => [l.label, here.filter((c) => c.languages.includes(l.id)).length] as const)
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${label} ${n}`)
    .join(", ");
  console.log(
    `| ${state.id} | ${here.filter((c) => c.role === "therapist").length} | ${here.filter((c) => c.role === "prescriber").length} | ${here.filter((c) => c.accepting_new_patients).length} | ${here.filter((c) => c.languages.includes("spanish")).length} | ${others || "—"} |`,
  );
}

console.log("\n### Other facts");
console.log(`- Licensed in more than one state: ${count((c) => c.licensed_states.length > 1)}`);
console.log(`- Not accepting new patients: ${count((c) => !c.accepting_new_patients)}`);
console.log(`- Self-pay only (no insurance): ${count((c) => c.insurances.length === 0)}`);
console.log(
  `- Perinatal certified (PMH-C): ${count((c) => c.approach_tags.includes("perinatal_certified"))}`,
);
console.log(`- Offer evening hours: ${count((c) => c.schedule.some((b) => b.end > "17:00"))}`);
console.log(`- Offer Saturday hours: ${count((c) => c.schedule.some((b) => b.day === 6))}`);
const genders = ["female", "male", "nonbinary"] as const;
console.log(`- Gender: ${genders.map((g) => `${g} ${count((c) => c.gender === g)}`).join(", ")}`);
