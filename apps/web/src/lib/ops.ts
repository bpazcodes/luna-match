/**
 * Server-side client for the ops API. The passcode lives in an httpOnly cookie set at
 * sign-in and is added here, on the web server, so it never reaches browser JavaScript.
 * Real access would use SSO and roles; the README says so.
 */
import type {
  EngineConfig,
  Escalation,
  MatchRun,
  Override,
  OverrideType,
  RelaxablePreference,
} from "@luna/shared";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ApiError, api } from "./api";

/**
 * Sign-in details pre-filled on the login page so reviewers only click "Sign in".
 * The passcode comes from server-side config; set OPS_DEMO_PASSCODE to an empty
 * value to turn pre-filling off (as a real deployment would, behind SSO).
 */
export const DEMO_SIGN_IN = {
  name: "Demo reviewer",
  passcode: process.env.OPS_DEMO_PASSCODE ?? "luna-ops-demo",
};

export const OPS_COOKIE = "luna_ops";
export const OPS_NAME_COOKIE = "luna_ops_name";

export async function operatorName() {
  return (await cookies()).get(OPS_NAME_COOKIE)?.value ?? "ops";
}

async function ops<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const passcode = (await cookies()).get(OPS_COOKIE)?.value;
  if (!passcode) redirect("/ops/login");
  try {
    return await api<T>(`/ops${path}`, { ...init, headers: { "x-ops-passcode": passcode } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect("/ops/login?expired=1");
    throw error;
  }
}

/** Checks a passcode without a session (sign-in). */
export async function passcodeWorks(passcode: string) {
  try {
    await api("/ops/feed", { headers: { "x-ops-passcode": passcode } });
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return false;
    throw error;
  }
}

// ── Response types ──────────────────────────────────────────────────────────

export type Overview = {
  window_days: number;
  matches: number;
  matches_by_source: { intake: number; rematch: number };
  full_match_rate: number | null;
  top_match_in_network_rate: number | null;
  top_match_available_72h_rate: number | null;
  average_top_score: number | null;
  match_to_booking_rate: number | null;
  relaxations: Record<RelaxablePreference, number>;
  supply_gaps: { where: string; count: number }[];
  crisis_resources_shown: number;
  latency_ms: { p50: number | null; p95: number | null };
  escalations_open: { total: number; urgent: number };
  explanations: { llm: number; template: number };
  config_version: number;
};

export type ConfigVersion = {
  version: number;
  active: boolean;
  note: string;
  created_by: string;
  created_at: string;
  config: EngineConfig;
};

export type OverrideRow = Override & {
  revoked_at: string | null;
  revoked_by: string | null;
  state: "active" | "scheduled" | "expired" | "revoked";
};

export type AuditRow = {
  id: string;
  created_at: string;
  source: "intake" | "rematch";
  state: string;
  appointment_type: string;
  urgency_level: string;
  config_version: number;
  result_count: number;
  top_clinician_id: string | null;
  top_score: number | null;
  relaxed: RelaxablePreference[];
  show_crisis_resources: boolean;
  supply_gap: boolean;
  latency_ms: number;
};

export type LoadRow = {
  clinician_id: string;
  full_name: string;
  role: "therapist" | "psychiatric_prescriber";
  licensed_states: string[];
  active_patients: number;
  max_active_patients: number;
  matches_last_7d: number;
  accepting_new_patients: boolean;
  utilization: number;
};

export type FeedEvent = {
  id: number;
  at: string;
  type: "slot_booked" | "slot_reopened" | "same_day_opening";
  clinician_id: string;
  clinician_name: string;
  slot_start: string;
  message: string;
};
export type FeedStatus = { running: boolean; interval_ms: number; recent: FeedEvent[] };

type RankRow = {
  rank: number;
  clinician_id: string;
  full_name: string;
  score: number;
  match_type: "full" | "close";
  group: string;
};
export type Preview = {
  as_of: string;
  current: RankRow[];
  candidate: RankRow[];
  moves: { clinician_id: string; from: number | null; to: number }[];
};

export type Replay = {
  match_id: string;
  identical: boolean;
  config_version: number;
  original: { rank: number; clinician_id: string; score: number }[];
  replayed: { rank: number; clinician_id: string; score: number }[];
};

export type NewOverride = {
  type: OverrideType;
  clinician_id: string;
  boost_points?: number;
  scope: { states?: string[]; insurers?: string[] };
  reason: string;
  created_by: string;
  expires_at: string | null;
};

// ── Endpoints ───────────────────────────────────────────────────────────────

const q = (params: Record<string, string | undefined>) => {
  const search = new URLSearchParams(
    Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])),
  ).toString();
  return search ? `?${search}` : "";
};

export const opsApi = {
  overview: () => ops<Overview>("/overview"),
  configs: () => ops<{ active_version: number; versions: ConfigVersion[] }>("/config"),
  saveConfig: (body: {
    config: Omit<EngineConfig, "version" | "created_at">;
    note: string;
    created_by: string;
    activate: boolean;
  }) => ops<ConfigVersion>("/config", { method: "POST", body }),
  activateConfig: (version: number) =>
    ops<ConfigVersion>(`/config/${version}/activate`, { method: "POST" }),
  preview: (intake: unknown, config: EngineConfig) =>
    ops<Preview>("/preview", { method: "POST", body: { intake, config } }),
  overrides: () => ops<{ overrides: OverrideRow[] }>("/overrides"),
  createOverride: (body: NewOverride) => ops<Override>("/overrides", { method: "POST", body }),
  revokeOverride: (id: string, by: string) =>
    ops<null>(`/overrides/${encodeURIComponent(id)}${q({ revoked_by: by })}`, {
      method: "DELETE",
    }),
  audit: (filters: { source?: string; state?: string; before?: string }) =>
    ops<{ runs: AuditRow[]; next_cursor: string | null }>(
      `/audit${q({ ...filters, limit: "25" })}`,
    ),
  auditDetail: (id: string) =>
    ops<{ run: MatchRun; clinician_names: Record<string, string> }>(
      `/audit/${encodeURIComponent(id)}`,
    ),
  replay: (id: string) =>
    ops<Replay>(`/audit/${encodeURIComponent(id)}/replay`, { method: "POST" }),
  load: () => ops<{ clinicians: LoadRow[] }>("/load"),
  feed: () => ops<FeedStatus>("/feed"),
  setFeed: (action: "start" | "stop" | "tick") =>
    ops<FeedStatus>("/feed", { method: "POST", body: { action } }),
  escalations: () => ops<{ escalations: Escalation[] }>("/escalations"),
  resolveEscalation: (id: string) =>
    ops<null>(`/escalations/${encodeURIComponent(id)}/resolve`, { method: "POST" }),
  reset: () => ops<{ ok: boolean }>("/reset", { method: "POST" }),
};

/** For the SSE proxy route. */
export async function opsPasscode() {
  return (await cookies()).get(OPS_COOKIE)?.value ?? null;
}
