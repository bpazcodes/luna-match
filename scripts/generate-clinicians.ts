/**
 * Generates the mock clinician roster: data/clinicians.json.
 *
 *   pnpm gen:clinicians
 *
 * Reproducible: a fixed seed means the same input always gives the same 83 clinicians.
 * All people are fictional. The supply per state is shaped on purpose so the demo can
 * show every engine behavior (see SUPPLY below), including one deliberate supply gap.
 */
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type ApproachTag,
  type Clinician,
  type ClinicianGender,
  ClinicianListSchema,
  type ClinicianRole,
  CREDENTIALS,
  type Credential,
  INSURERS,
  type InsurerId,
  type Language,
  PERINATAL_SPECIALTIES,
  type ScheduleBlock,
  type Specialty,
  STATES,
  type StateCode,
} from "@luna/shared";

// ── Deterministic randomness ────────────────────────────────────────────────

const SEED = 20261211;

/** mulberry32: tiny, fast, seedable PRNG. */
function createRandom(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = createRandom(SEED);
const chance = (p: number) => random() < p;
const between = (min: number, max: number) => Math.floor(random() * (max - min + 1)) + min;
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
function weightedPick<T extends string>(weights: Record<T, number>): T {
  const entries = Object.entries(weights) as [T, number][];
  let roll = random() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1]?.[0] as T;
}

// ── Supply shape ────────────────────────────────────────────────────────────
// [therapists, prescribers] whose primary license is in each state.
// AK has no prescriber on purpose: "medication in Alaska" demonstrates the supply-gap path.

const SUPPLY: Record<StateCode, [number, number]> = {
  CA: [9, 3],
  NY: [9, 3],
  TX: [8, 2],
  FL: [8, 2],
  NJ: [5, 2],
  IL: [5, 1],
  PA: [5, 1],
  GA: [4, 1],
  NC: [4, 1],
  MD: [3, 1],
  VA: [3, 1],
  DC: [1, 0],
  AK: [1, 0],
};

/** Telehealth clinicians often hold a second license in a neighboring state. */
const NEIGHBORS: Record<StateCode, StateCode[]> = {
  CA: ["TX"],
  NY: ["NJ", "PA"],
  NJ: ["NY", "PA"],
  PA: ["NJ", "NY"],
  TX: ["FL", "GA"],
  FL: ["GA", "NC"],
  GA: ["FL", "NC"],
  NC: ["VA", "GA"],
  IL: ["PA", "TX"],
  MD: ["DC", "VA"],
  VA: ["DC", "MD"],
  DC: ["MD", "VA"],
  AK: ["CA"],
};

const LANGUAGE_ODDS: Partial<Record<Language, Partial<Record<StateCode, number>>>> = {
  spanish: { CA: 0.4, TX: 0.45, FL: 0.45, NY: 0.3, NJ: 0.3, IL: 0.3 },
  portuguese: { FL: 0.12, NJ: 0.15, NY: 0.05 },
  haitian_creole: { FL: 0.12, NY: 0.08 },
  mandarin: { CA: 0.12, NY: 0.1 },
};
const DEFAULT_SPANISH_ODDS = 0.08;

// ── Names (fictional; surname pools nudged by spoken language for realism) ──

const FIRST_NAMES: Record<ClinicianGender, string[]> = {
  female: [
    "Amara",
    "Beatriz",
    "Camila",
    "Danielle",
    "Elena",
    "Fatima",
    "Grace",
    "Hannah",
    "Imani",
    "Jasmine",
    "Keiko",
    "Leah",
    "Maya",
    "Nadia",
    "Olivia",
    "Priya",
    "Rachel",
    "Sofia",
    "Tamara",
    "Valeria",
    "Whitney",
    "Ximena",
    "Yasmin",
    "Zoe",
    "Adriana",
    "Brianna",
    "Carmen",
    "Diana",
    "Esther",
    "Gabriela",
    "Helena",
    "Isabel",
    "Julia",
    "Kendra",
    "Lucia",
    "Monique",
    "Naomi",
    "Paula",
    "Renata",
    "Simone",
    "Talia",
    "Vanessa",
    "Wen",
    "Aisha",
    "Claire",
    "Erin",
    "Mei",
    "Rosa",
    "Tessa",
    "Lauren",
    "Alicia",
    "Nicole",
    "Marisol",
    "Jade",
    "Ingrid",
  ],
  male: [
    "Andre",
    "Daniel",
    "Gabriel",
    "Marcus",
    "Rafael",
    "Samuel",
    "Thomas",
    "Victor",
    "Kevin",
    "Luis",
  ],
  nonbinary: ["Avery", "Jordan", "Quinn", "Riley", "Sage", "Rowan"],
};

const SURNAMES = {
  general: [
    "Adams",
    "Bennett",
    "Brooks",
    "Carter",
    "Coleman",
    "Ellis",
    "Foster",
    "Graham",
    "Hayes",
    "Hughes",
    "Jenkins",
    "Kim",
    "Lawson",
    "Mitchell",
    "Morgan",
    "Nguyen",
    "Okafor",
    "Patel",
    "Price",
    "Reed",
    "Russell",
    "Shah",
    "Simmons",
    "Sullivan",
    "Thompson",
    "Walker",
    "Warren",
    "Washington",
    "Whitfield",
    "Young",
    "Abernathy",
    "Banks",
    "Delaney",
    "Fischer",
    "Greene",
    "Harper",
    "Iyer",
    "Johansson",
    "Kapoor",
    "Lindqvist",
    "Mensah",
    "Novak",
    "Osei",
    "Quinlan",
  ],
  spanish: [
    "Alvarez",
    "Castillo",
    "Delgado",
    "Escobar",
    "Flores",
    "Gutierrez",
    "Herrera",
    "Jimenez",
    "Lopez",
    "Martinez",
    "Navarro",
    "Ortega",
    "Ramirez",
    "Salazar",
    "Torres",
    "Vargas",
  ],
  portuguese: ["Almeida", "Barbosa", "Carvalho", "Costa", "Ferreira", "Oliveira", "Souza"],
  haitian_creole: ["Baptiste", "Charles", "Dorvil", "Jean-Louis", "Pierre", "Toussaint"],
  mandarin: ["Chen", "Huang", "Li", "Liu", "Wang", "Zhang", "Zhou"],
} satisfies Record<string, string[]>;

const PRONOUNS: Record<ClinicianGender, string> = {
  female: "she/her",
  male: "he/him",
  nonbinary: "they/them",
};

// ── Clinical profile odds ───────────────────────────────────────────────────

const THERAPIST_SPECIALTY_ODDS: Record<Specialty, number> = {
  anxiety: 0.7,
  depression: 0.6,
  postpartum: 0.5,
  pregnancy: 0.35,
  infertility: 0.2,
  pregnancy_loss: 0.2,
  birth_trauma: 0.2,
  trauma: 0.35,
  ocd: 0.15,
  menopause: 0.2,
  grief: 0.25,
  life_transitions: 0.4,
  parenting: 0.3,
  couples: 0.08, // LMFTs get a much higher chance below
  adhd: 0.12,
};

const PRESCRIBER_SPECIALTY_ODDS: Partial<Record<Specialty, number>> = {
  anxiety: 0.8,
  depression: 0.8,
  postpartum: 0.6,
  pregnancy: 0.5,
  ocd: 0.3,
  adhd: 0.35,
  menopause: 0.3,
  trauma: 0.25,
};

const NATIONAL_INSURER_ODDS: Partial<Record<InsurerId, number>> = {
  aetna: 0.55,
  bcbs: 0.6,
  cigna: 0.5,
  unitedhealthcare: 0.5,
  optum: 0.35,
  humana: 0.25,
  oscar: 0.25,
  ambetter: 0.2,
  medicare: 0.3,
  medicaid: 0.3,
  tricare: 0.12,
};

const SPECIALTY_PHRASES: Record<Specialty, string> = {
  anxiety: "anxiety",
  depression: "depression",
  postpartum: "the postpartum transition",
  pregnancy: "pregnancy",
  infertility: "fertility challenges",
  pregnancy_loss: "pregnancy loss",
  birth_trauma: "birth trauma",
  trauma: "trauma",
  ocd: "OCD",
  menopause: "the menopause transition",
  grief: "grief",
  life_transitions: "major life transitions",
  parenting: "the pressures of parenting",
  couples: "relationship challenges",
  adhd: "ADHD",
};

const STYLE_SENTENCES = [
  "Sessions are warm, collaborative and practical.",
  "She focuses on small, steady steps that fit into real life.",
  "Clients describe sessions as calm, honest and judgment-free.",
  "The work blends evidence-based tools with genuine compassion.",
  "Every plan is built together, at a pace that feels right.",
  "Expect a grounded, down-to-earth space to be fully yourself.",
];

// ── Builders ────────────────────────────────────────────────────────────────

const usedNames = new Set<string>();

function buildName(gender: ClinicianGender, languages: Language[]): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    const culture = languages.find(
      (l): l is Exclude<Language, "english"> => l !== "english" && chance(0.75),
    );
    const pool = culture ? SURNAMES[culture] : SURNAMES.general;
    const name = `${pick(FIRST_NAMES[gender])} ${pick(pool)}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
  throw new Error("Ran out of unique names");
}

function buildStates(primary: StateCode): StateCode[] {
  const states = new Set<StateCode>([primary]);
  if (primary === "AK") return [...states]; // keep the AK supply gap clean
  if (chance(0.35)) states.add(pick(NEIGHBORS[primary]));
  if (chance(0.1)) states.add(pick(NEIGHBORS[primary]));
  // D.C. is covered mostly by clinicians licensed in Maryland or Virginia.
  if ((primary === "MD" || primary === "VA") && chance(0.6)) states.add("DC");
  return [...states];
}

function buildLanguages(primary: StateCode): Language[] {
  const languages: Language[] = ["english"];
  for (const [language, odds] of Object.entries(LANGUAGE_ODDS) as [
    Language,
    Partial<Record<StateCode, number>>,
  ][]) {
    const p = odds[primary] ?? (language === "spanish" ? DEFAULT_SPANISH_ODDS : 0);
    if (chance(p)) languages.push(language);
  }
  return languages;
}

function buildSpecialties(role: ClinicianRole, credential: Credential): Specialty[] {
  const odds: Partial<Record<Specialty, number>> =
    role === "therapist" ? { ...THERAPIST_SPECIALTY_ODDS } : PRESCRIBER_SPECIALTY_ODDS;
  if (credential === "LMFT") odds.couples = 0.6;
  const chosen = (Object.entries(odds) as [Specialty, number][])
    .filter(([, p]) => chance(p))
    .map(([s]) => s);
  // Everyone lists at least 3 and at most 6 focus areas.
  const all = Object.keys(odds) as Specialty[];
  while (chosen.length < 3) {
    const extra = pick(all);
    if (!chosen.includes(extra)) chosen.push(extra);
  }
  return chosen.slice(0, 6);
}

function buildApproachTags(specialties: Specialty[], languages: Language[]): ApproachTag[] {
  const tags: ApproachTag[] = [];
  const perinatalCount = specialties.filter((s) => PERINATAL_SPECIALTIES.includes(s)).length;
  if (perinatalCount >= 2 && chance(0.6)) tags.push("perinatal_certified");
  const traumaFocus = specialties.includes("trauma") || specialties.includes("birth_trauma");
  if (chance(traumaFocus ? 0.7 : 0.2)) tags.push("trauma_informed");
  if (chance(0.35)) tags.push("lgbtq_affirming");
  if (chance(languages.length > 1 ? 0.6 : 0.25)) tags.push("culturally_responsive");
  return tags;
}

function buildInsurances(states: StateCode[]): InsurerId[] {
  if (chance(0.06)) return []; // a few clinicians are self-pay only
  const accepted = (Object.entries(NATIONAL_INSURER_ODDS) as [InsurerId, number][])
    .filter(([, p]) => chance(p))
    .map(([id]) => id);
  for (const insurer of INSURERS) {
    if (insurer.states === "all") continue;
    const local = (insurer.states as readonly StateCode[]).some((s) => states.includes(s));
    if (local && chance(0.5)) accepted.push(insurer.id);
  }
  if (accepted.length === 0) accepted.push("bcbs");
  return accepted;
}

const WEEKDAYS = [1, 2, 3, 4, 5];
const PATTERNS = {
  mornings: { start: "08:00", end: "12:00", days: [3, 5] },
  days: { start: "09:00", end: "17:00", days: [3, 4] },
  afternoons: { start: "12:00", end: "17:00", days: [2, 4] },
  evenings: { start: "17:00", end: "21:00", days: [2, 4] },
} as const;

function buildSchedule(): ScheduleBlock[] {
  const patternNames = Object.keys(PATTERNS) as (keyof typeof PATTERNS)[];
  const chosen = new Set([pick(patternNames)]);
  if (chance(0.45)) chosen.add(pick(patternNames));

  const blocks: ScheduleBlock[] = [];
  for (const name of chosen) {
    const { start, end, days } = PATTERNS[name];
    const dayCount = between(days[0], days[1]);
    const shuffled = [...WEEKDAYS].sort(() => random() - 0.5).slice(0, dayCount);
    for (const day of shuffled.sort()) blocks.push({ day, start, end });
  }
  if (chance(0.25)) blocks.push({ day: 6, start: "09:00", end: "13:00" }); // Saturday
  return dedupeOverlaps(blocks);
}

const MAX_HOURS_PER_DAY = 9;
const hourOf = (hhmm: string) => Number(hhmm.slice(0, 2));

/**
 * When two patterns touch or overlap on the same day, merge them, but never into a day
 * longer than MAX_HOURS_PER_DAY (the second block is dropped instead). Separate blocks
 * with a gap (e.g. morning + evening) stay separate.
 */
function dedupeOverlaps(blocks: ScheduleBlock[]): ScheduleBlock[] {
  const sorted = [...blocks].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const merged: ScheduleBlock[] = [];
  for (const block of sorted) {
    const last = merged.at(-1);
    const touches = last && last.day === block.day && block.start <= last.end;
    if (!last || !touches) {
      merged.push({ ...block });
      continue;
    }
    const latestEnd = [last.end, block.end].sort().at(-1) ?? last.end; // "HH:MM" sorts as time
    if (hourOf(latestEnd) - hourOf(last.start) <= MAX_HOURS_PER_DAY) last.end = latestEnd;
  }
  return merged;
}

function buildBio(
  firstName: string,
  credential: Credential,
  specialties: Specialty[],
  gender: ClinicianGender,
  tags: ApproachTag[],
): string {
  const credentialLabel = CREDENTIALS.find((c) => c.id === credential)?.label ?? credential;
  const focus = specialties.slice(0, 3).map((s) => SPECIALTY_PHRASES[s]);
  const focusText =
    focus.length > 1 ? `${focus.slice(0, -1).join(", ")} and ${focus.at(-1)}` : focus[0];
  const article = /^[AEIOU]/.test(credentialLabel) ? "an" : "a";
  let style = pick(STYLE_SENTENCES);
  if (gender !== "female")
    style = style
      .replace(/^She /, gender === "male" ? "He " : "They ")
      .replace("They focuses", "They focus");
  const certified = tags.includes("perinatal_certified")
    ? " Certified in perinatal mental health (PMH-C)."
    : "";
  return `${firstName} is ${article} ${credentialLabel.toLowerCase().replace("(md)", "(MD)")} who supports women through ${focusText}.${certified} ${style}`;
}

function buildClinician(index: number, primary: StateCode, role: ClinicianRole): Clinician {
  const gender = weightedPick<ClinicianGender>({ female: 0.78, male: 0.15, nonbinary: 0.07 });
  const credential =
    role === "therapist"
      ? weightedPick<Credential>({
          LCSW: 0.35,
          LMFT: 0.25,
          LPC: 0.25,
          PsyD: 0.15,
          "PMHNP-BC": 0,
          MD: 0,
        })
      : weightedPick<Credential>({ "PMHNP-BC": 0.7, MD: 0.3, LCSW: 0, LMFT: 0, LPC: 0, PsyD: 0 });
  const states = buildStates(primary);
  const languages = buildLanguages(primary);
  const specialties = buildSpecialties(role, credential);
  const approach_tags = buildApproachTags(specialties, languages);
  const full_name = buildName(gender, languages);
  const max_active_patients = role === "therapist" ? between(18, 30) : between(60, 110);
  const atCapacity = chance(0.07);
  const active_patients = atCapacity
    ? max_active_patients
    : Math.round(max_active_patients * (0.35 + random() * 0.6));
  const timezone = STATES.find((s) => s.id === primary)?.timezone ?? "America/New_York";

  return {
    id: `clin_${String(index).padStart(3, "0")}`,
    full_name,
    pronouns: PRONOUNS[gender],
    gender,
    credentials: credential,
    role,
    appointment_types: [role === "therapist" ? "therapy" : "medication"],
    licensed_states: states,
    languages,
    specialties,
    approach_tags,
    insurances: buildInsurances(states),
    timezone,
    years_experience: between(2, 24),
    bio: buildBio(
      full_name.split(" ")[0] ?? full_name,
      credential,
      specialties,
      gender,
      approach_tags,
    ),
    max_active_patients,
    active_patients,
    matches_last_7d: Math.floor(random() ** 1.6 * 10),
    // A few clinicians have room but paused intake (e.g. leave); at-capacity ones never accept.
    accepting_new_patients: !atCapacity && !chance(0.04),
    schedule: buildSchedule(),
  };
}

// ── Main ────────────────────────────────────────────────────────────────────

const clinicians: Clinician[] = [];
let index = 1;
for (const [state, [therapists, prescribers]] of Object.entries(SUPPLY) as [
  StateCode,
  [number, number],
][]) {
  for (let i = 0; i < therapists; i++) clinicians.push(buildClinician(index++, state, "therapist"));
  for (let i = 0; i < prescribers; i++)
    clinicians.push(buildClinician(index++, state, "prescriber"));
}

const validated = ClinicianListSchema.parse(clinicians);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outFile = resolve(root, "data/clinicians.json");
writeFileSync(outFile, `${JSON.stringify(validated, null, 2)}\n`);
console.log(`Wrote ${validated.length} clinicians to data/clinicians.json (seed ${SEED})`);
