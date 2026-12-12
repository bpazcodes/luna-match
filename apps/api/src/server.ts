import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { env } from "./env";
import { buildDeps } from "./wiring";

/** The scheduling client calls back into this same app, which exists once createApp returns. */
let app: ReturnType<typeof createApp> | undefined;
const deps = buildDeps((input, init) => {
  if (!app) throw new Error("App not ready");
  return app.request(input, init);
});
const ready = createApp(deps, { webOrigin: env.webOrigin });
app = ready;
if (env.feedEnabled) deps.feed.start();

serve({ fetch: ready.fetch, port: env.port }, (info) => {
  console.log(`Luna Match API on http://localhost:${info.port} · docs at /docs`);
  console.log(
    `Explanations: ${env.explainEnabled ? `OpenAI (${env.explainModel})` : "template (no API key)"}`,
  );
});
