/**
 * Care Navigation escalations.
 *
 * Every escalation lands in the ops console's inbox. If ESCALATION_WEBHOOK_URL is set, it is
 * also POSTed there, which is how it would reach Asana, GoHighLevel or Slack through n8n or
 * Zapier. The payload carries a random patient reference and a summary, never identity.
 */
import type { Escalation } from "@luna/shared";
import { desc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { escalations } from "../db/schema";
import { newId } from "../lib/ids";
import type { FetchLike } from "../scheduling/client";

export type NewEscalation = Pick<Escalation, "type" | "priority" | "patient_ref" | "summary">;

export interface EscalationSink {
  raise(input: NewEscalation): Promise<Escalation>;
}

export function createEscalationSink(options: {
  db: Db;
  clock: () => string;
  webhookUrl?: string;
  fetch?: FetchLike;
}): EscalationSink {
  return {
    async raise(input) {
      const escalation: Escalation = {
        id: newId("esc"),
        created_at: options.clock(),
        ...input,
        target: options.webhookUrl ? "webhook" : "mock_inbox",
        delivery_status: "delivered",
        status: "open",
      };

      if (options.webhookUrl) {
        escalation.delivery_status = await deliver(
          options.webhookUrl,
          escalation,
          options.fetch ?? fetch,
        );
      }

      options.db
        .insert(escalations)
        .values({
          id: escalation.id,
          data: escalation,
          created_at: escalation.created_at,
          status: "open",
        })
        .run();
      return escalation;
    },
  };
}

async function deliver(url: string, escalation: Escalation, fetchFn: FetchLike) {
  try {
    const res = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: "luna-match", ...escalation }),
      signal: AbortSignal.timeout(4000),
    });
    return res.ok ? "delivered" : "failed";
  } catch {
    return "failed";
  }
}

export function listEscalations(db: Db): Escalation[] {
  return db
    .select()
    .from(escalations)
    .orderBy(desc(escalations.created_at))
    .all()
    .map((row) => ({ ...row.data, status: row.status as Escalation["status"] }));
}

export function resolveEscalation(db: Db, id: string): boolean {
  return (
    db.update(escalations).set({ status: "resolved" }).where(eq(escalations.id, id)).run().changes >
    0
  );
}
