/**
 * How the matching API talks to the scheduling service: over HTTP, with an API key.
 * In this repo the service runs in the same process, so `fetch` is the mounted app's
 * own request handler; set SCHEDULING_BASE_URL to call a separate deployment instead.
 */
import type { Slot } from "@luna/shared";
import type { Appointment } from "./service";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class SchedulingError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`Scheduling service error ${status}: ${code}`);
  }
}

export interface SchedulingClient {
  openSlots(clinicianIds: string[], from: string, to: string): Promise<Slot[]>;
  book(slotId: string, externalRef: string): Promise<Appointment>;
  cancel(appointmentId: string): Promise<void>;
}

export function createSchedulingClient(options: {
  baseUrl: string;
  apiKey: string;
  fetch: FetchLike;
  /** Give up on a vendor call after this long (default 5 s). */
  timeoutMs?: number;
}): SchedulingClient {
  const call = async (path: string, init: RequestInit = {}) => {
    let res: Response;
    try {
      res = await options.fetch(`${options.baseUrl}/mock-scheduling${path}`, {
        ...init,
        headers: {
          "content-type": "application/json",
          "x-api-key": options.apiKey,
          ...init.headers,
        },
        signal: init.signal ?? AbortSignal.timeout(options.timeoutMs ?? 5000),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new SchedulingError(504, "timeout");
      }
      throw error;
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new SchedulingError(res.status, body.error ?? "unknown");
    }
    return res;
  };

  return {
    async openSlots(clinicianIds, from, to) {
      if (clinicianIds.length === 0) return [];
      const query = new URLSearchParams({
        clinician_ids: clinicianIds.join(","),
        from,
        to,
        status: "open",
      });
      const res = await call(`/v1/slots?${query}`);
      return ((await res.json()) as { slots: Slot[] }).slots;
    },
    async book(slotId, externalRef) {
      const res = await call("/v1/appointments", {
        method: "POST",
        body: JSON.stringify({ slot_id: slotId, external_ref: externalRef }),
      });
      return (await res.json()) as Appointment;
    },
    async cancel(appointmentId) {
      await call(`/v1/appointments/${appointmentId}`, { method: "DELETE" });
    },
  };
}
