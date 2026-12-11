import { ENGINE_VERSION } from "@luna/engine";
import { Hono } from "hono";
import { cors } from "hono/cors";

/** Builds the HTTP app. Kept separate from server.ts so tests can call it without a network port. */
export function createApp() {
  const app = new Hono();

  app.use("*", cors({ origin: process.env.WEB_ORIGIN ?? "*" }));

  app.get("/health", (c) => c.json({ status: "ok", engineVersion: ENGINE_VERSION }));

  return app;
}
