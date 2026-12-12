/** Settings read from the environment, with safe local defaults. See .env.example. */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Load apps/api/.env when it exists. Variables already set in the environment win,
// and tests never read it.
const ENV_FILE = fileURLToPath(new URL("../.env", import.meta.url));
if (!process.env.VITEST && existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const DEFAULT_DB = fileURLToPath(new URL("../.data/luna.db", import.meta.url));

export const env = {
  port: Number(process.env.PORT ?? 4000),
  webOrigin: process.env.WEB_ORIGIN ?? "*",
  databasePath: process.env.DATABASE_PATH ?? DEFAULT_DB,
  /** Demo-grade shared passcode for /ops. Real access would use SSO + roles. */
  opsPasscode: process.env.OPS_PASSCODE ?? "luna-ops-demo",
  /** Model for natural-language explanations. The template fallback needs no key. */
  explainModel: process.env.EXPLAIN_MODEL ?? "gpt-6.2-sol",
  explainEnabled: Boolean(process.env.OPENAI_API_KEY),
  /** The mock scheduling service's own API key (it behaves like a third-party vendor). */
  schedulingApiKey: process.env.SCHEDULING_API_KEY ?? "mock-scheduling-key",
  /** Leave empty to call the scheduling service mounted in this same process. */
  schedulingBaseUrl: process.env.SCHEDULING_BASE_URL ?? "",
  /** Optional real webhook (n8n, Zapier, Asana…) for Care Navigation escalations. */
  escalationWebhookUrl: process.env.ESCALATION_WEBHOOK_URL ?? "",
  feedEnabled: process.env.FEED_ENABLED !== "false",
  feedIntervalMs: Number(process.env.FEED_INTERVAL_MS ?? 6000),
};
