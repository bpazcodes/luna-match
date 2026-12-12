/** The brief's endpoints: POST /match, GET /clinicians, GET /match/explain, plus live data. */
import { MatchResponseSchema } from "@luna/shared";
import { describe, expect, it } from "vitest";
import { schedulingSlots } from "./db/schema";
import { createOpenAIExplainer, templateExplainer } from "./services/explain";
import { buildTestApp, intake } from "./test-helpers";

describe("POST /match", () => {
  it("returns ranked, well-formed results, all licensed in the patient's state", async () => {
    const api = buildTestApp();
    const res = await api.post("/match", intake);
    expect(res.status).toBe(200);
    const body = MatchResponseSchema.parse(res.json);
    expect(body.results.length).toBeGreaterThan(0);
    expect(body.results.length).toBeLessThanOrEqual(6);
    expect(body.results.map((r) => r.rank)).toEqual(body.results.map((_, i) => i + 1));

    for (const r of body.results) {
      const clinician = await api.get(`/clinicians/${r.clinician_id}`);
      expect(clinician.json.licensed_states).toContain("TX");
      expect(clinician.json.appointment_types).toContain("therapy");
    }
  });

  it("explains each result with the brief's output fields", async () => {
    const api = buildTestApp();
    const [top] = (await api.post("/match", intake)).json.results;
    expect(top).toMatchObject({
      full_name: expect.any(String),
      score: expect.any(Number),
      explanation: expect.stringContaining("Licensed in Texas"),
      available: expect.any(Boolean),
    });
    expect(top.overlapping_attributes.length).toBeGreaterThan(0);
  });

  it("rejects invalid intake with one readable issue per field", async () => {
    const api = buildTestApp();
    const res = await api.post("/match", { state: "ZZ", appointment_type: "massage" });
    expect(res.status).toBe(400);
    expect(res.json.issues.map((i: { path: string }) => i.path)).toEqual(
      expect.arrayContaining(["state", "appointment_type", "insurance_provider"]),
    );
  });

  it("rejects an insurer that isn't offered in the patient's state", async () => {
    const api = buildTestApp();
    const res = await api.post("/match", { ...intake, insurance_provider: "fidelis_care" });
    expect(res.status).toBe(400);
  });

  it("records every match in the audit log and can fetch it back", async () => {
    const api = buildTestApp();
    const { json } = await api.post("/match", intake);
    expect((await api.get(`/matches/${json.match_id}`)).json).toEqual(json);
    expect((await api.get("/matches/mt_missing")).status).toBe(404);
  });

  it("routes a supply gap to Care Navigation", async () => {
    const api = buildTestApp();
    const res = await api.post("/match", {
      state: "AK",
      insurance_provider: "aetna",
      appointment_type: "medication",
    });
    expect(res.json.supply_gap).toBe(true);
    expect(res.json.results).toEqual([]);
    const inbox = await api.ops("GET", "/escalations");
    expect(inbox.json.escalations[0]).toMatchObject({ type: "supply_gap", status: "open" });
  });

  it("shows crisis resources for urgent intakes", async () => {
    const api = buildTestApp();
    const res = await api.post("/match", { ...intake, urgency_level: "immediate" });
    expect(res.json.show_crisis_resources).toBe(true);
  });
});

describe("real-time availability", () => {
  it("a same-day opening from the live feed lifts that clinician to 'available within the hour'", async () => {
    const api = buildTestApp();
    const { results } = (await api.post("/match", intake)).json;
    const last = results.at(-1);

    // The outside world changes: this clinician opens a slot 30 minutes from now.
    const start = new Date(Date.parse(api.deps.clock()) + 30 * 60_000).toISOString();
    api.deps.db
      .insert(schedulingSlots)
      .values({
        id: `slot_live_${last.clinician_id}`,
        clinician_id: last.clinician_id,
        start,
        end: new Date(Date.parse(start) + 3_600_000).toISOString(),
        status: "open",
      })
      .run();

    const again = (await api.post("/match", intake)).json;
    const audit = await api.ops("GET", `/audit/${again.match_id}`);
    const evaluation = audit.json.run.evaluations.find(
      (e: { clinician_id: string }) => e.clinician_id === last.clinician_id,
    );
    expect(evaluation.reason_codes).toContain("AVAILABLE_WITHIN_1H");
    expect(evaluation.features.availability.score).toBe(1);
  });

  it("the feed simulator changes availability and reports each event", async () => {
    const api = buildTestApp();
    const events = [];
    const unsubscribe = api.deps.feed.subscribe((e) => events.push(e));
    for (let i = 0; i < 10; i++) api.deps.feed.tick();
    unsubscribe();
    expect(events.length).toBeGreaterThan(5);
    expect(api.deps.feed.status().recent.length).toBe(events.length);
  });
});

describe("GET /clinicians", () => {
  it("lists mock clinicians with filters and pagination", async () => {
    const api = buildTestApp();
    const all = await api.get("/clinicians?page_size=100");
    expect(all.json.total).toBe(83);

    const tx = await api.get("/clinicians?state=TX&language=spanish&page_size=5");
    expect(tx.json.data.length).toBeLessThanOrEqual(5);
    for (const c of tx.json.data) {
      expect(c.licensed_states).toContain("TX");
      expect(c.languages).toContain("spanish");
    }
  });

  it("shows a clinician with their open slots", async () => {
    const api = buildTestApp();
    const res = await api.get("/clinicians/clin_001");
    expect(res.status).toBe(200);
    expect(res.json.open_slots.length).toBeGreaterThan(0);
    expect(res.json.open_slots.every((s: { status: string }) => s.status === "open")).toBe(true);
    expect((await api.get("/clinicians/clin_999")).status).toBe(404);
  });
});

describe("GET /match/explain", () => {
  it("explains the top match with the template when no LLM is configured, and caches it", async () => {
    const api = buildTestApp();
    const match = (await api.post("/match", intake)).json;
    const first = await api.get(`/match/explain?match_id=${match.match_id}`);
    expect(first.json).toMatchObject({
      clinician_id: match.results[0].clinician_id,
      source: "template",
      cached: false,
    });
    expect(first.json.explanation).toContain(match.results[0].full_name);
    const second = await api.get(`/match/explain?match_id=${match.match_id}`);
    expect(second.json).toMatchObject({ explanation: first.json.explanation, cached: true });
  });

  it("explains a specific clinician, and 404s for one not in the match", async () => {
    const api = buildTestApp();
    const match = (await api.post("/match", intake)).json;
    const second = match.results[1].clinician_id;
    expect(
      (await api.get(`/match/explain?match_id=${match.match_id}&clinician_id=${second}`)).json
        .clinician_id,
    ).toBe(second);
    expect(
      (await api.get(`/match/explain?match_id=${match.match_id}&clinician_id=clin_999`)).status,
    ).toBe(404);
  });

  it("uses the model's text when the call succeeds", async () => {
    const text = "Victor speaks Spanish and is in-network.";
    const fake = fakeOpenAI(async () => ({
      status: "completed",
      model: "gpt-6.2-sol",
      output_text: text,
      output: [{ type: "message", content: [{ type: "output_text", text }] }],
    }));
    const api = buildTestApp({
      explainer: createOpenAIExplainer({ model: "gpt-6.2-sol", client: fake.client }),
    });
    const match = (await api.post("/match", intake)).json;
    const res = await api.get(`/match/explain?match_id=${match.match_id}`);
    expect(res.json).toMatchObject({ source: "llm", model: "gpt-6.2-sol" });
    expect(fake.calls[0]).toMatchObject({ store: false });

    // Data minimization: the prompt carries preferences, never the patient reference.
    const prompt = JSON.stringify(fake.calls[0]);
    expect(prompt).not.toContain(match.patient_ref);
    expect(prompt).toContain("Spanish");
  });

  it("falls back to the template when the model errors, declines or stops early", async () => {
    for (const behavior of [
      async () => {
        throw new Error("network down");
      },
      async () => ({
        status: "completed",
        model: "x",
        output_text: "",
        output: [{ type: "message", content: [{ type: "refusal", refusal: "No." }] }],
      }),
      async () => ({
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
        model: "x",
        output_text: "Victor",
        output: [{ type: "message", content: [{ type: "output_text", text: "Victor" }] }],
      }),
    ]) {
      const fake = fakeOpenAI(behavior);
      const api = buildTestApp({
        explainer: createOpenAIExplainer({ model: "gpt-6.2-sol", client: fake.client }),
      });
      const match = (await api.post("/match", intake)).json;
      const res = await api.get(`/match/explain?match_id=${match.match_id}`);
      expect(res.json.source).toBe("template");
    }
  });

  it("the template mentions what differs for a close match", async () => {
    const api = buildTestApp({ explainer: templateExplainer });
    const match = (
      await api.post("/match", {
        state: "FL",
        language: "portuguese",
        insurance_provider: "aetna",
        appointment_type: "therapy",
      })
    ).json;
    const close = match.results.find((r: { match_type: string }) => r.match_type === "close");
    const res = await api.get(
      `/match/explain?match_id=${match.match_id}&clinician_id=${close.clinician_id}`,
    );
    expect(res.json.explanation).toContain("Worth knowing");
  });
});

/** A stand-in for the OpenAI client: records requests, returns what `respond` gives. */
function fakeOpenAI(respond: () => Promise<unknown>) {
  const calls: unknown[] = [];
  const client = {
    responses: {
      create: async (params: unknown) => {
        calls.push(params);
        return respond();
      },
    },
  };
  // biome-ignore lint/suspicious/noExplicitAny: minimal stand-in for the SDK client
  return { calls, client: client as any };
}
