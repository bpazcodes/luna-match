/**
 * Server-side client for the Luna Match API. Only server components and server actions
 * import this, so the API address never reaches the browser and no CORS is needed.
 */
import type { Booking, Clinician, MatchResponse, Slot, SwitchDecision } from "@luna/shared";

export const API_URL = process.env.API_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues: { path: string; message: string }[] = [],
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  init?: { method?: string; body?: unknown; headers?: Record<string, string> },
): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: init?.method ?? "GET",
    headers: { "content-type": "application/json", ...init?.headers },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      res.status,
      json?.error ?? "error",
      json?.message ?? "Something went wrong.",
      json?.issues,
    );
  }
  return json as T;
}

export type ClinicianWithSlots = Clinician & { open_slots: Slot[] };
export type SwitchState = {
  sessions_with_feedback: number;
  latest_decision: SwitchDecision | null;
  can_rematch: boolean;
  feedback_due: boolean;
};
export type BookingDetail = { booking: Booking; clinician: Clinician; switch_state: SwitchState };
export type FeedbackOutcome = {
  decision: SwitchDecision;
  can_rematch: boolean;
  sessions_with_clinician: number;
  message: string;
  escalation_id: string | null;
};
export type Explanation = {
  match_id: string;
  clinician_id: string;
  explanation: string;
  source: "llm" | "template";
  model: string | null;
  cached: boolean;
};

export const matchApi = {
  create: (intake: unknown) => api<MatchResponse>("/match", { method: "POST", body: intake }),
  get: (id: string) => api<MatchResponse>(`/matches/${encodeURIComponent(id)}`),
  explain: (matchId: string, clinicianId: string) =>
    api<Explanation>(
      `/match/explain?match_id=${encodeURIComponent(matchId)}&clinician_id=${encodeURIComponent(clinicianId)}`,
    ),
  clinician: (id: string) => api<ClinicianWithSlots>(`/clinicians/${encodeURIComponent(id)}`),
};

export const careApi = {
  book: (input: { match_id: string; clinician_id: string; slot_id: string }) =>
    api<Booking>("/bookings", { method: "POST", body: input }),
  get: (id: string) => api<BookingDetail>(`/bookings/${encodeURIComponent(id)}`),
  complete: (id: string) =>
    api<Booking>(`/bookings/${encodeURIComponent(id)}/complete`, { method: "POST" }),
  nextSession: (id: string) =>
    api<Booking>(`/bookings/${encodeURIComponent(id)}/next-session`, { method: "POST" }),
  feedback: (input: unknown) => api<FeedbackOutcome>("/feedback", { method: "POST", body: input }),
  rematch: (bookingId: string) =>
    api<MatchResponse>("/rematch", { method: "POST", body: { booking_id: bookingId } }),
};
