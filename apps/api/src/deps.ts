/**
 * Everything the routes need, passed in explicitly. Production wiring lives in server.ts;
 * tests build the same object with an in-memory database, a fixed clock and fake LLM.
 */
import type { Db } from "./db/client";
import type { SchedulingClient } from "./scheduling/client";
import type { AvailabilityFeed } from "./scheduling/feed";
import type { EscalationSink } from "./services/escalations";
import type { Explainer } from "./services/explain";

export interface Deps {
  db: Db;
  /** Current time as an ISO string. Injected so tests and replays control it. */
  clock: () => string;
  scheduling: SchedulingClient;
  schedulingApiKey: string;
  explainer: Explainer;
  escalations: EscalationSink;
  feed: AvailabilityFeed;
  opsPasscode: string;
}
