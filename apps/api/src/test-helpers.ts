/** A complete API on an in-memory database with a controllable clock. No network, no LLM. */
import { createApp } from "./app";
import { openDb } from "./db/client";
import { seedDatabase } from "./db/seed";
import type { Deps } from "./deps";
import { createSchedulingClient } from "./scheduling/client";
import { AvailabilityFeed } from "./scheduling/feed";
import { createEscalationSink } from "./services/escalations";
import { type Explainer, templateExplainer } from "./services/explain";

/** Monday Dec 14, 2026, 10:00 AM in New York. */
export const NOW = "2026-12-14T15:00:00.000Z";
export const PASSCODE = "test-passcode";

export function buildTestApp(options: { explainer?: Explainer } = {}) {
  let now = NOW;
  const clock = () => now;
  const db = openDb(":memory:");
  seedDatabase(db, now);

  let app: ReturnType<typeof createApp> | undefined;
  const deps: Deps = {
    db,
    clock,
    scheduling: createSchedulingClient({
      baseUrl: "http://local",
      apiKey: "test-key",
      fetch: async (input, init) => {
        if (!app) throw new Error("not ready");
        return app.request(input, init);
      },
    }),
    schedulingApiKey: "test-key",
    explainer: options.explainer ?? templateExplainer,
    escalations: createEscalationSink({ db, clock }),
    feed: new AvailabilityFeed(db, clock, 1000, seededRandom(7)),
    opsPasscode: PASSCODE,
  };
  app = createApp(deps);
  const ready = app;

  const call = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const res = await ready.request(path, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    // biome-ignore lint/suspicious/noExplicitAny: test helper returns parsed JSON of any shape
    const json: any = text ? JSON.parse(text) : null;
    return { status: res.status, json };
  };

  return {
    app: ready,
    deps,
    setNow(iso: string) {
      now = iso;
    },
    get: (path: string) => call("GET", path),
    post: (path: string, body?: unknown) => call("POST", path, body ?? {}),
    ops: (method: string, path: string, body?: unknown) =>
      call(method, `/ops${path}`, body, { "x-ops-passcode": PASSCODE }),
  };
}

export const intake = {
  state: "TX",
  language: "spanish",
  insurance_provider: "bcbs",
  appointment_type: "therapy",
  clinical_needs: ["postpartum", "anxiety"],
  preferred_time_slots: ["evening"],
} as const;

function seededRandom(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
