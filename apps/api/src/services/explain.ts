/**
 * GET /match/explain: a natural-language explanation of why a clinician was matched.
 *
 * An OpenAI model writes it from the engine's structured breakdown only. The engine has already
 * decided the ranking; the model just puts that decision into warm, plain words. If there is
 * no API key, the call fails, times out or is declined, a template writes it instead, so the
 * endpoint always answers. Explanations are cached per match and clinician.
 *
 * Privacy: the prompt carries the patient's matching preferences (state, language, needs…)
 * and fictional clinician data. No name, contact details or patient reference is sent, and
 * the request asks OpenAI not to store the response (store: false).
 */
import {
  APPROACH_TAGS,
  type Clinician,
  FEATURE_LABELS,
  INSURERS,
  LANGUAGES,
  labelOf,
  type MatchResult,
  type MatchRun,
  SPECIALTIES,
  STATES,
  TIME_SLOTS,
} from "@luna/shared";
import { eq } from "drizzle-orm";
import OpenAI from "openai";
import { explanations } from "../db/schema";
import type { Deps } from "../deps";
import { clinicianSource } from "../sources";

export interface ExplainInput {
  run: MatchRun;
  result: MatchResult;
  clinician: Clinician;
}

export interface Explanation {
  text: string;
  source: "llm" | "template";
  model: string | null;
}

export interface Explainer {
  explain(input: ExplainInput): Promise<Explanation>;
}

// ── Template (always available) ─────────────────────────────────────────────

const firstName = (c: Clinician) => c.full_name.split(" ")[0] ?? c.full_name;
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function templateExplanation({ result, clinician }: ExplainInput): string {
  const name = firstName(clinician);
  const standing =
    result.match_type === "full"
      ? result.rank === 1
        ? "your strongest match"
        : "a strong match for everything you asked for"
      : "a close match";
  const reasons = result.explanation.split(" · ").map(lowerFirst).join(", ");
  const sentences = [
    `${clinician.full_name}, ${clinician.credentials}, is ${standing} (${result.score}/100).`,
    `Why ${name}: ${reasons}.`,
  ];
  if (result.differences.length > 0) {
    sentences.push(`Worth knowing: ${result.differences.map(lowerFirst).join("; ")}.`);
  }
  return sentences.join(" ");
}

export const templateExplainer: Explainer = {
  async explain(input) {
    return { text: templateExplanation(input), source: "template", model: null };
  },
};

// ── OpenAI ──────────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You write the short "Why this match?" note a patient reads on LunaJoy, a virtual mental health practice for women, including during pregnancy and after birth.

You receive the patient's matching preferences and the facts the matching engine used to rank one clinician. The ranking is already decided. Your job is to explain it in warm, plain words.

Write 2 to 4 sentences, at most 90 words, addressed to the patient as "you". Refer to the clinician by first name, using the pronouns given.
- Use only the facts provided. Never invent experience, outcomes or personal details.
- Lead with what matters most for this patient, such as insurance, availability, language or focus areas.
- For a close match, say kindly and plainly what differs from what they asked for, and what they can do about it when the facts suggest something (for example, checking out-of-network benefits).
- Do not mention scores, weights, algorithms, load balancing or internal rules.
- No diagnosis, no clinical advice, no promises.
- Plain text only: no markdown, lists or headings.`;

/** Builds the facts sent to the model: preferences and the breakdown, nothing identifying. */
export function explainFacts({ run, result, clinician }: ExplainInput) {
  const { intake } = run;
  const evaluation = run.evaluations.find((e) => e.clinician_id === clinician.id);
  return {
    patient_preferences: {
      state: labelOf(STATES, intake.state),
      appointment_type: intake.appointment_type,
      insurance:
        intake.insurance_provider === "self_pay"
          ? "Self-pay"
          : labelOf(INSURERS, intake.insurance_provider),
      language: labelOf(LANGUAGES, intake.language),
      clinician_gender_preference: intake.gender_preference,
      focus_areas: intake.clinical_needs.map((n) => labelOf(SPECIALTIES, n)),
      preferred_times: intake.preferred_time_slots.map((t) => labelOf(TIME_SLOTS, t)),
      urgency: intake.urgency_level,
    },
    clinician: {
      full_name: clinician.full_name,
      pronouns: clinician.pronouns,
      credentials: clinician.credentials,
      years_experience: clinician.years_experience,
      languages: clinician.languages.map((l) => labelOf(LANGUAGES, l)),
      focus_areas: clinician.specialties.map((s) => labelOf(SPECIALTIES, s)),
      approach: clinician.approach_tags.map((a) => labelOf(APPROACH_TAGS, a)),
    },
    match: {
      rank: result.rank,
      of: run.results.length,
      match_type: result.match_type,
      in_network: result.in_network,
      next_opening:
        result.explanation.split(" · ").find((p) => /available|opening/i.test(p)) ?? null,
      what_matches: result.overlapping_attributes.map((o) => o.label),
      what_differs: result.differences,
      strongest_factors: Object.entries(evaluation?.features ?? {})
        .filter(([, f]) => f.applies && f.weight > 0)
        .sort(([, a], [, b]) => b.weight * b.score - a.weight * a.score)
        .slice(0, 3)
        .map(([id]) => FEATURE_LABELS[id as keyof typeof FEATURE_LABELS]),
    },
    notices_shown_to_patient: run.relaxations.map((r) => r.message),
  };
}

export function createOpenAIExplainer(options: {
  model: string;
  client?: OpenAI;
  fallback?: Explainer;
}): Explainer {
  const client = options.client ?? new OpenAI();
  const fallback = options.fallback ?? templateExplainer;

  return {
    async explain(input) {
      try {
        const response = await client.responses.create(
          {
            model: options.model,
            // Low effort: a short, grounded paragraph doesn't need deep reasoning.
            reasoning: { effort: "low" },
            instructions: SYSTEM_PROMPT,
            input: JSON.stringify(explainFacts(input), null, 2),
            max_output_tokens: 2000,
            // Nothing to keep on OpenAI's side: the text is cached here, per match.
            store: false,
          },
          { timeout: 20_000, maxRetries: 1 },
        );

        // A refusal arrives as a "refusal" content part; an incomplete answer has a reason.
        const refused = response.output.some(
          (item) => item.type === "message" && item.content.some((part) => part.type === "refusal"),
        );
        if (refused || response.status !== "completed") return fallback.explain(input);

        const text = response.output_text.trim();
        if (!text) return fallback.explain(input);
        return { text, source: "llm", model: response.model };
      } catch (error) {
        console.warn("Explanation fell back to the template:", (error as Error).message);
        return fallback.explain(input);
      }
    },
  };
}

// ── Cached lookup used by the route ─────────────────────────────────────────

export type ExplainOutcome =
  | { ok: true; clinician_id: string; explanation: Explanation; cached: boolean }
  | { ok: false; reason: "no_results" | "not_in_results" };

export async function explainMatch(
  deps: Deps,
  run: MatchRun,
  clinicianId?: string,
): Promise<ExplainOutcome> {
  const result = clinicianId
    ? run.results.find((r) => r.clinician_id === clinicianId)
    : run.results[0];
  if (!result) return { ok: false, reason: clinicianId ? "not_in_results" : "no_results" };

  const key = `${run.id}:${result.clinician_id}`;
  const cached = deps.db.select().from(explanations).where(eq(explanations.key, key)).get();
  if (cached) {
    return {
      ok: true,
      clinician_id: result.clinician_id,
      cached: true,
      explanation: {
        text: cached.text,
        source: cached.source as Explanation["source"],
        model: cached.model,
      },
    };
  }

  const clinician = clinicianSource.byId(deps.db, result.clinician_id);
  if (!clinician) return { ok: false, reason: "not_in_results" };

  const explanation = await deps.explainer.explain({ run, result, clinician });
  deps.db
    .insert(explanations)
    .values({
      key,
      match_id: run.id,
      clinician_id: result.clinician_id,
      text: explanation.text,
      source: explanation.source,
      model: explanation.model,
      created_at: deps.clock(),
    })
    .onConflictDoNothing()
    .run();
  return { ok: true, clinician_id: result.clinician_id, cached: false, explanation };
}
