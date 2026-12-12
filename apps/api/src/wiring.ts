/** Production wiring: real database, real clock, an OpenAI explainer (if a key is set), the live feed. */
import { openDb } from "./db/client";
import { isSeeded, seedDatabase } from "./db/seed";
import type { Deps } from "./deps";
import { env } from "./env";
import { createSchedulingClient, type FetchLike } from "./scheduling/client";
import { AvailabilityFeed } from "./scheduling/feed";
import { topUpSlots } from "./scheduling/service";
import { createEscalationSink } from "./services/escalations";
import { createOpenAIExplainer, templateExplainer } from "./services/explain";
import { clinicianSource } from "./sources";

const clock = () => new Date().toISOString();

/**
 * `selfFetch` lets the API reach the scheduling service mounted in the same process
 * through its HTTP interface, without a network hop.
 */
export function buildDeps(
  selfFetch: (input: string, init?: RequestInit) => Response | Promise<Response>,
): Deps {
  const db = openDb(env.databasePath);
  const now = clock();
  if (!isSeeded(db)) seedDatabase(db, now);
  else topUpSlots(db, clinicianSource.all(db), now);

  const fetchFn: FetchLike = env.schedulingBaseUrl
    ? fetch
    : async (input, init) => selfFetch(input, init);

  return {
    db,
    clock,
    scheduling: createSchedulingClient({
      baseUrl: env.schedulingBaseUrl,
      apiKey: env.schedulingApiKey,
      fetch: fetchFn,
    }),
    schedulingApiKey: env.schedulingApiKey,
    explainer: env.explainEnabled
      ? createOpenAIExplainer({ model: env.explainModel })
      : templateExplainer,
    escalations: createEscalationSink({
      db,
      clock,
      webhookUrl: env.escalationWebhookUrl || undefined,
    }),
    feed: new AvailabilityFeed(db, clock, env.feedIntervalMs),
    opsPasscode: env.opsPasscode,
  };
}
