/**
 * Ops API, behind a shared passcode (demo-grade; real access would use SSO + roles).
 *
 * Makes the backend-only logic visible and operable by non-engineers: KPIs, versioned
 * weights with a what-if preview, overrides, the audit log with replay, caseload, the live
 * availability feed and the Care Navigation inbox.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  EngineConfigSchema,
  EscalationSchema,
  MatchRunSchema,
  OverrideSchema,
  PatientIntakeSchema,
} from "@luna/shared";
import { and, desc, eq, lt, type SQL } from "drizzle-orm";
import type { Context, Next } from "hono";
import { streamSSE } from "hono/streaming";
import { engineConfigs, matchRuns, overrides } from "../db/schema";
import { seedDatabase } from "../db/seed";
import type { Deps } from "../deps";
import { ErrorSchema, notFound, validationHook } from "../lib/http";
import { newId } from "../lib/ids";
import { listEscalations, resolveEscalation } from "../services/escalations";
import { getRun, previewMatch, replayRun } from "../services/matching";
import { loadDistribution, overview } from "../services/metrics";
import { clinicianSource, configSource } from "../sources";

const tags = ["Ops"];
const security = [{ OpsPasscode: [] }];
const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { "application/json": { schema } },
});
const body = <T extends z.ZodType>(schema: T) => ({
  required: true,
  content: { "application/json": { schema } },
});
const error = (description: string) => json(ErrorSchema, description);
const route = <R extends Parameters<typeof createRoute>[0]>(r: R) =>
  createRoute({ tags, security, ...r });

const ConfigVersionSchema = z.object({
  version: z.number(),
  active: z.boolean(),
  note: z.string(),
  created_by: z.string(),
  created_at: z.string(),
  config: EngineConfigSchema,
});

const OverrideRowSchema = OverrideSchema.extend({
  revoked_at: z.string().nullable(),
  revoked_by: z.string().nullable(),
  state: z.enum(["active", "scheduled", "expired", "revoked"]),
});

const AuditRowSchema = z.object({
  id: z.string(),
  created_at: z.string(),
  source: z.string(),
  state: z.string(),
  appointment_type: z.string(),
  urgency_level: z.string(),
  config_version: z.number(),
  result_count: z.number(),
  top_clinician_id: z.string().nullable(),
  top_score: z.number().nullable(),
  relaxed: z.array(z.string()),
  show_crisis_resources: z.boolean(),
  supply_gap: z.boolean(),
  latency_ms: z.number(),
});

// ── Route definitions ───────────────────────────────────────────────────────

const routes = {
  overview: route({
    method: "get",
    path: "/overview",
    summary: "KPIs for the last 7 days",
    responses: { 200: json(z.record(z.string(), z.unknown()), "KPIs") },
  }),
  configs: route({
    method: "get",
    path: "/config",
    summary: "Weights and settings: active version and history",
    responses: {
      200: json(
        z.object({ active_version: z.number(), versions: z.array(ConfigVersionSchema) }),
        "Versions",
      ),
    },
  }),
  createConfig: route({
    method: "post",
    path: "/config",
    summary: "Save a new configuration version",
    request: {
      body: body(
        z.object({
          config: EngineConfigSchema.omit({ version: true, created_at: true }),
          note: z.string().min(3).openapi({ description: "Why this change (kept in the history)" }),
          created_by: z.string().min(1),
          activate: z.boolean().default(false),
        }),
      ),
    },
    responses: { 201: json(ConfigVersionSchema, "Saved"), 400: error("Invalid") },
  }),
  activateConfig: route({
    method: "post",
    path: "/config/{version}/activate",
    summary: "Make a version active (also how you roll back)",
    request: { params: z.object({ version: z.coerce.number().int() }) },
    responses: { 200: json(ConfigVersionSchema, "Active"), 404: error("Not found") },
  }),
  preview: route({
    method: "post",
    path: "/preview",
    summary: "What-if: rank one intake with the active and a draft configuration",
    request: {
      body: body(z.object({ intake: PatientIntakeSchema, config: EngineConfigSchema })),
    },
    responses: { 200: json(z.record(z.string(), z.unknown()), "Both rankings and how ranks move") },
  }),
  listOverrides: route({
    method: "get",
    path: "/overrides",
    summary: "All overrides, including expired and revoked",
    responses: { 200: json(z.object({ overrides: z.array(OverrideRowSchema) }), "Overrides") },
  }),
  createOverride: route({
    method: "post",
    path: "/overrides",
    summary: "Create an override (exclude, pause new matches, or a bounded boost)",
    request: {
      body: body(OverrideSchema.omit({ id: true, created_at: true })),
    },
    responses: {
      201: json(OverrideSchema, "Created"),
      400: error("Invalid"),
      404: error("Clinician not found"),
    },
  }),
  revokeOverride: route({
    method: "delete",
    path: "/overrides/{id}",
    summary: "Revoke an override (kept in history)",
    request: {
      params: z.object({ id: z.string() }),
      query: z.object({ revoked_by: z.string().default("ops") }),
    },
    responses: { 204: { description: "Revoked" }, 404: error("Not found") },
  }),
  audit: route({
    method: "get",
    path: "/audit",
    summary: "Audit log of every match, newest first",
    request: {
      query: z.object({
        source: z.enum(["intake", "rematch"]).optional(),
        state: z.string().optional(),
        before: z
          .string()
          .optional()
          .openapi({ description: "Cursor: created_at of the last row seen" }),
        limit: z.coerce.number().int().min(1).max(200).default(50),
      }),
    },
    responses: {
      200: json(
        z.object({ runs: z.array(AuditRowSchema), next_cursor: z.string().nullable() }),
        "Runs",
      ),
    },
  }),
  auditDetail: route({
    method: "get",
    path: "/audit/{id}",
    summary: "Everything the engine saw and decided for one match",
    request: { params: z.object({ id: z.string() }) },
    responses: {
      200: json(
        z.object({ run: MatchRunSchema, clinician_names: z.record(z.string(), z.string()) }),
        "The run",
      ),
      404: error("Not found"),
    },
  }),
  replay: route({
    method: "post",
    path: "/audit/{id}/replay",
    summary: "Re-run the engine on the stored inputs and check the result is identical",
    request: { params: z.object({ id: z.string() }) },
    responses: {
      200: json(z.record(z.string(), z.unknown()), "Replay outcome"),
      404: error("Not found"),
    },
  }),
  load: route({
    method: "get",
    path: "/load",
    summary: "Caseload and recent matches per clinician",
    responses: {
      200: json(z.object({ clinicians: z.array(z.record(z.string(), z.unknown())) }), "Load"),
    },
  }),
  feed: route({
    method: "get",
    path: "/feed",
    summary: "Live availability feed: status and recent events",
    responses: { 200: json(z.record(z.string(), z.unknown()), "Feed status") },
  }),
  setFeed: route({
    method: "post",
    path: "/feed",
    summary: "Start or stop the live availability simulator, or advance it one step",
    request: { body: body(z.object({ action: z.enum(["start", "stop", "tick"]) })) },
    responses: { 200: json(z.record(z.string(), z.unknown()), "Feed status") },
  }),
  escalations: route({
    method: "get",
    path: "/escalations",
    summary: "Care Navigation inbox",
    responses: { 200: json(z.object({ escalations: z.array(EscalationSchema) }), "Escalations") },
  }),
  resolveEscalation: route({
    method: "post",
    path: "/escalations/{id}/resolve",
    summary: "Mark an escalation as resolved",
    request: { params: z.object({ id: z.string() }) },
    responses: { 204: { description: "Resolved" }, 404: error("Not found") },
  }),
  reset: route({
    method: "post",
    path: "/reset",
    summary: "Reload the demo data from /data (wipes the audit log)",
    responses: { 200: json(z.object({ ok: z.boolean() }), "Reset") },
  }),
};

// ── Handlers ────────────────────────────────────────────────────────────────

export function opsRoutes(deps: Deps) {
  const app = new OpenAPIHono({ defaultHook: validationHook });
  const { db } = deps;

  app.use("*", requirePasscode(deps.opsPasscode));

  app.openapi(routes.overview, (c) => c.json(overview(deps), 200));

  app.openapi(routes.configs, (c) => {
    const versions = configSource.history(db);
    return c.json({ active_version: configSource.active(db).version, versions }, 200);
  });

  app.openapi(routes.createConfig, (c) => {
    const input = c.req.valid("json");
    const now = deps.clock();
    const version = (configSource.history(db)[0]?.version ?? 0) + 1;
    const config = {
      ...input.config,
      version,
      note: input.note,
      created_by: input.created_by,
      created_at: now,
    };
    const row = {
      version,
      config,
      active: false,
      note: input.note,
      created_by: input.created_by,
      created_at: now,
    };
    db.insert(engineConfigs).values(row).run();
    if (input.activate) activate(version);
    return c.json({ ...row, active: input.activate }, 201);
  });

  const activate = (version: number) =>
    db.transaction((tx) => {
      tx.update(engineConfigs).set({ active: false }).run();
      tx.update(engineConfigs)
        .set({ active: true })
        .where(eq(engineConfigs.version, version))
        .run();
    });

  app.openapi(routes.activateConfig, (c) => {
    const { version } = c.req.valid("param");
    if (!configSource.byVersion(db, version)) return c.json(notFound(`Version ${version}`), 404);
    activate(version);
    const row = configSource.byVersion(db, version);
    return c.json(row as NonNullable<typeof row>, 200);
  });

  app.openapi(routes.preview, async (c) => {
    const { intake, config } = c.req.valid("json");
    return c.json(await previewMatch(deps, intake, config), 200);
  });

  app.openapi(routes.listOverrides, (c) => {
    const now = deps.clock();
    const rows = db.select().from(overrides).orderBy(desc(overrides.id)).all();
    const list = rows
      .map((row) => {
        const o = row.data;
        const state = row.revoked_at
          ? "revoked"
          : o.expires_at && o.expires_at <= now
            ? "expired"
            : o.created_at > now
              ? "scheduled"
              : "active";
        return { ...o, revoked_at: row.revoked_at, revoked_by: row.revoked_by, state } as const;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return c.json({ overrides: list }, 200);
  });

  app.openapi(routes.createOverride, (c) => {
    const input = c.req.valid("json");
    if (!clinicianSource.byId(db, input.clinician_id)) return c.json(notFound("Clinician"), 404);
    if (input.type === "boost" && !input.boost_points) {
      return c.json(
        { error: "invalid_request", message: "A boost needs boost_points (1 to 5)." },
        400,
      );
    }
    const override = { ...input, id: newId("ovr"), created_at: deps.clock() };
    db.insert(overrides)
      .values({ id: override.id, data: override, clinician_id: override.clinician_id })
      .run();
    return c.json(override, 201);
  });

  app.openapi(routes.revokeOverride, (c) => {
    const { id } = c.req.valid("param");
    const { revoked_by } = c.req.valid("query");
    const changed = db
      .update(overrides)
      .set({ revoked_at: deps.clock(), revoked_by })
      .where(eq(overrides.id, id))
      .run().changes;
    return changed ? c.body(null, 204) : c.json(notFound("Override"), 404);
  });

  app.openapi(routes.audit, (c) => {
    const q = c.req.valid("query");
    const filters: SQL[] = [];
    if (q.source) filters.push(eq(matchRuns.source, q.source));
    if (q.state) filters.push(eq(matchRuns.state, q.state));
    if (q.before) filters.push(lt(matchRuns.created_at, q.before));
    const { record: _, ...columns } = matchRuns;
    const runs = db
      .select({
        id: columns.id,
        created_at: columns.created_at,
        source: columns.source,
        state: columns.state,
        appointment_type: columns.appointment_type,
        urgency_level: columns.urgency_level,
        config_version: columns.config_version,
        result_count: columns.result_count,
        top_clinician_id: columns.top_clinician_id,
        top_score: columns.top_score,
        relaxed: columns.relaxed,
        show_crisis_resources: columns.show_crisis_resources,
        supply_gap: columns.supply_gap,
        latency_ms: columns.latency_ms,
      })
      .from(matchRuns)
      .where(and(...filters))
      .orderBy(desc(matchRuns.created_at))
      .limit(q.limit)
      .all();
    const next_cursor = runs.length === q.limit ? (runs.at(-1)?.created_at ?? null) : null;
    return c.json({ runs, next_cursor }, 200);
  });

  app.openapi(routes.auditDetail, (c) => {
    const run = getRun(deps, c.req.valid("param").id);
    if (!run) return c.json(notFound("Match"), 404);
    const clinician_names = Object.fromEntries(
      clinicianSource.byIds(db, Object.keys(run.load_snapshot)).map((cl) => [cl.id, cl.full_name]),
    );
    return c.json({ run, clinician_names }, 200);
  });

  app.openapi(routes.replay, (c) => {
    const run = getRun(deps, c.req.valid("param").id);
    if (!run) return c.json(notFound("Match"), 404);
    return c.json(replayRun(deps, run), 200);
  });

  app.openapi(routes.load, (c) => c.json({ clinicians: loadDistribution(deps) }, 200));

  app.openapi(routes.feed, (c) => c.json(deps.feed.status(), 200));

  app.openapi(routes.setFeed, (c) => {
    const { action } = c.req.valid("json");
    if (action === "start") deps.feed.start();
    if (action === "stop") deps.feed.stop();
    if (action === "tick") deps.feed.tick();
    return c.json(deps.feed.status(), 200);
  });

  /** Server-sent events: one message per availability change. */
  app.get("/feed/stream", (c) =>
    streamSSE(c, async (stream) => {
      const unsubscribe = deps.feed.subscribe((event) => {
        void stream.writeSSE({
          event: "availability",
          id: String(event.id),
          data: JSON.stringify(event),
        });
      });
      stream.onAbort(unsubscribe);
      while (!stream.aborted) {
        await stream.writeSSE({ event: "ping", data: deps.clock() });
        await stream.sleep(25_000);
      }
      unsubscribe();
    }),
  );

  app.openapi(routes.escalations, (c) => c.json({ escalations: listEscalations(db) }, 200));

  app.openapi(routes.resolveEscalation, (c) =>
    resolveEscalation(db, c.req.valid("param").id)
      ? c.body(null, 204)
      : c.json(notFound("Escalation"), 404),
  );

  app.openapi(routes.reset, (c) => {
    seedDatabase(db, deps.clock());
    return c.json({ ok: true }, 200);
  });

  return app;
}

/**
 * Header `x-ops-passcode`. The SSE stream also accepts `?passcode=`, because browsers'
 * EventSource can't send headers (the web app proxies it server-side anyway).
 */
function requirePasscode(passcode: string) {
  return async (c: Context, next: Next) => {
    const given =
      c.req.header("x-ops-passcode") ??
      (c.req.path.endsWith("/feed/stream") ? c.req.query("passcode") : undefined);
    if (given !== passcode) {
      return c.json({ error: "unauthorized", message: "Ops passcode required" }, 401);
    }
    await next();
  };
}
