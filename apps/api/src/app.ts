/**
 * Builds the HTTP app from its dependencies. Kept apart from server.ts so tests can call
 * it without a network port.
 *
 *   /                    patient-facing API (match, clinicians, explain, booking, feedback)
 *   /ops/*               ops API (passcode)
 *   /mock-scheduling/*   the "external" scheduling vendor (its own API key)
 *   /docs                Swagger UI · /openapi.json the spec
 */

import { swaggerUI } from "@hono/swagger-ui";
import { OpenAPIHono } from "@hono/zod-openapi";
import { ENGINE_VERSION } from "@luna/engine";
import { cors } from "hono/cors";
import type { Deps } from "./deps";
import { opsRoutes } from "./routes/ops";
import { publicRoutes } from "./routes/public";
import { schedulingRoutes } from "./scheduling/routes";

export function createApp(deps: Deps, options: { webOrigin?: string } = {}) {
  const app = new OpenAPIHono();

  app.use("*", cors({ origin: options.webOrigin ?? "*" }));

  app.get("/health", (c) => c.json({ status: "ok", engineVersion: ENGINE_VERSION }));

  app.route("/", publicRoutes(deps));
  app.route("/ops", opsRoutes(deps));
  app.route("/mock-scheduling", schedulingRoutes(deps));

  app.openAPIRegistry.registerComponent("securitySchemes", "OpsPasscode", {
    type: "apiKey",
    in: "header",
    name: "x-ops-passcode",
  });
  app.openAPIRegistry.registerComponent("securitySchemes", "SchedulingApiKey", {
    type: "apiKey",
    in: "header",
    name: "x-api-key",
  });
  app.doc31("/openapi.json", {
    openapi: "3.1.0",
    info: {
      title: "Luna Match API",
      version: ENGINE_VERSION,
      description:
        "Smart clinician matching for LunaJoy's technical challenge. Candidate prototype; all clinicians are fictional.",
    },
    tags: [
      { name: "Matching", description: "The brief's core endpoints" },
      { name: "Clinicians" },
      { name: "Care", description: "Booking, feedback and the controlled switching flow" },
      { name: "Ops", description: "Operations console API (passcode)" },
      {
        name: "Mock scheduling (external)",
        description: "Stand-in for a calendar vendor (API key)",
      },
    ],
  });
  app.get("/docs", swaggerUI({ url: "/openapi.json" }));

  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: "internal_error", message: "Something went wrong on our side." }, 500);
  });

  return app;
}
