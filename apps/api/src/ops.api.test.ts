/** Ops API: access, versioned weights, overrides, audit replay, KPIs. */
import { DEFAULT_ENGINE_CONFIG } from "@luna/shared";
import { describe, expect, it } from "vitest";
import { buildTestApp, intake } from "./test-helpers";

describe("ops access", () => {
  it("requires the passcode", async () => {
    const api = buildTestApp();
    expect((await api.get("/ops/overview")).status).toBe(401);
    expect((await api.ops("GET", "/overview")).status).toBe(200);
  });
});

describe("versioned weights", () => {
  const draft = () => {
    const { version: _v, created_at: _c, ...config } = structuredClone(DEFAULT_ENGINE_CONFIG);
    config.weights.flexible.language = 0.5;
    return config;
  };

  it("saves a new version, activates it, and new matches record which version they used", async () => {
    const api = buildTestApp();
    const saved = await api.ops("POST", "/config", {
      config: draft(),
      note: "Weigh language more for bilingual demand",
      created_by: "ops-test",
      activate: true,
    });
    expect(saved.status).toBe(201);
    expect(saved.json.version).toBe(2);

    const match = (await api.post("/match", intake)).json;
    expect((await api.ops("GET", `/audit/${match.match_id}`)).json.run.config_version).toBe(2);

    await api.ops("POST", "/config/1/activate");
    expect((await api.ops("GET", "/config")).json.active_version).toBe(1);
  });

  it("previews a draft side by side with the active weights, without recording", async () => {
    const api = buildTestApp();
    const res = await api.ops("POST", "/preview", { intake, config: { ...draft(), version: 99 } });
    expect(res.json.current.length).toBeGreaterThan(0);
    expect(res.json.candidate.length).toBeGreaterThan(0);
    expect((await api.ops("GET", "/audit")).json.runs).toEqual([]);
  });
});

describe("overrides", () => {
  it("excluding a clinician removes them and logs the override on the match", async () => {
    const api = buildTestApp();
    const top = (await api.post("/match", intake)).json.results[0];
    const created = await api.ops("POST", "/overrides", {
      type: "exclude",
      clinician_id: top.clinician_id,
      reason: "License renewal pending",
      created_by: "ops-test",
      expires_at: null,
    });
    expect(created.status).toBe(201);

    const after = (await api.post("/match", intake)).json;
    expect(after.results.map((r: { clinician_id: string }) => r.clinician_id)).not.toContain(
      top.clinician_id,
    );
    const run = (await api.ops("GET", `/audit/${after.match_id}`)).json.run;
    expect(run.overrides_applied).toContainEqual({
      override_id: created.json.id,
      clinician_id: top.clinician_id,
    });

    await api.ops("DELETE", `/overrides/${created.json.id}`);
    const list = (await api.ops("GET", "/overrides")).json.overrides;
    expect(list.find((o: { id: string }) => o.id === created.json.id).state).toBe("revoked");
  });

  it("refuses a boost without points", async () => {
    const api = buildTestApp();
    const res = await api.ops("POST", "/overrides", {
      type: "boost",
      clinician_id: "clin_001",
      reason: "Ramp up",
      created_by: "ops-test",
      expires_at: null,
    });
    expect(res.status).toBe(400);
  });
});

describe("audit replay", () => {
  it("reproduces a past match exactly, even after weights, overrides, load and availability changed", async () => {
    const api = buildTestApp();
    const match = (await api.post("/match", intake)).json;

    // The world moves on.
    await api.ops("POST", "/config", {
      config: (() => {
        const { version: _v, created_at: _c, ...c } = structuredClone(DEFAULT_ENGINE_CONFIG);
        c.weights.flexible.availability = 0.9;
        return c;
      })(),
      note: "Availability first",
      created_by: "ops-test",
      activate: true,
    });
    await api.ops("POST", "/overrides", {
      type: "exclude",
      clinician_id: match.results[0].clinician_id,
      reason: "On leave",
      created_by: "ops-test",
      expires_at: null,
    });
    const slot = (await api.get(`/clinicians/${match.results[1].clinician_id}`)).json.open_slots[0];
    await api.post("/bookings", {
      match_id: match.match_id,
      clinician_id: match.results[1].clinician_id,
      slot_id: slot.id,
    });
    for (let i = 0; i < 20; i++) api.deps.feed.tick();
    api.setNow("2026-12-20T15:00:00.000Z");

    const replay = await api.ops("POST", `/audit/${match.match_id}/replay`);
    expect(replay.json.identical).toBe(true);
    expect(replay.json.config_version).toBe(1);
  });

  it("lists runs newest first with a cursor, and shows clinician names in the detail", async () => {
    const api = buildTestApp();
    await api.post("/match", intake);
    api.setNow("2026-12-14T16:00:00.000Z");
    const second = (await api.post("/match", { ...intake, urgency_level: "immediate" })).json;
    const page = (await api.ops("GET", "/audit?limit=1")).json;
    expect(page.runs[0].id).toBe(second.match_id);
    const next = (
      await api.ops("GET", `/audit?limit=1&before=${encodeURIComponent(page.next_cursor)}`)
    ).json;
    expect(next.runs).toHaveLength(1);
    const detail = (await api.ops("GET", `/audit/${second.match_id}`)).json;
    expect(detail.clinician_names[second.results[0].clinician_id]).toBe(
      second.results[0].full_name,
    );
  });
});

describe("KPIs and load", () => {
  it("summarizes matches, bookings and relaxations", async () => {
    const api = buildTestApp();
    await api.post("/match", intake);
    await api.post("/match", {
      state: "FL",
      language: "portuguese",
      insurance_provider: "aetna",
      appointment_type: "therapy",
    });
    const kpis = (await api.ops("GET", "/overview")).json;
    expect(kpis.matches).toBe(2);
    expect(kpis.relaxations.language).toBe(1);
    expect(kpis.config_version).toBe(1);
  });

  it("lists caseload per clinician, busiest first", async () => {
    const api = buildTestApp();
    const load = (await api.ops("GET", "/load")).json.clinicians;
    expect(load).toHaveLength(83);
    expect(load[0].utilization).toBeGreaterThanOrEqual(load.at(-1).utilization);
  });

  it("reset reloads the demo world", async () => {
    const api = buildTestApp();
    await api.post("/match", intake);
    await api.ops("POST", "/reset");
    expect((await api.ops("GET", "/overview")).json.matches).toBe(0);
  });
});

describe("docs", () => {
  it("publishes an OpenAPI spec with the brief's endpoints, and Swagger UI", async () => {
    const api = buildTestApp();
    const spec = (await api.get("/openapi.json")).json;
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining(["/match", "/clinicians", "/match/explain"]),
    );
    expect((await api.app.request("/docs")).status).toBe(200);
  });
});
