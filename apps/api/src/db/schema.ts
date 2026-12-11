/**
 * SQLite tables (Drizzle ORM). Mock data is seeded from /data/*.json on first boot;
 * everything that changes at runtime (audit log, bookings, load, config versions,
 * overrides, escalations) lives here.
 *
 * Two groups of tables:
 *  - Matching API: clinicians, engine_configs, overrides, match_runs, explanations,
 *    bookings, session_feedback, escalations.
 *  - Mock scheduling service (stands in for an external calendar): scheduling_slots,
 *    scheduling_appointments. The matching API never reads these directly; it goes
 *    through the scheduling service's HTTP API, like it would with a real vendor.
 */
import type {
  BookingStatus,
  Clinician,
  EngineConfig,
  Escalation,
  FeedbackReason,
  MatchRun,
  Override,
  SessionFeedback,
  SwitchDecision,
} from "@luna/shared";
import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const json = <T>(name: string) => text(name, { mode: "json" }).$type<T>();
const bool = (name: string) => integer(name, { mode: "boolean" });

// ── Matching API ────────────────────────────────────────────────────────────

export const clinicians = sqliteTable("clinicians", {
  id: text("id").primaryKey(),
  full_name: text("full_name").notNull(),
  role: text("role").notNull(),
  /** The static profile (licenses, languages, specialties, insurances, schedule…). */
  profile: json<Clinician>("profile").notNull(),
  /** Live load signals, updated as patients book. */
  active_patients: integer("active_patients").notNull(),
  matches_last_7d: integer("matches_last_7d").notNull(),
  accepting_new_patients: bool("accepting_new_patients").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const engineConfigs = sqliteTable("engine_configs", {
  version: integer("version").primaryKey(),
  config: json<EngineConfig>("config").notNull(),
  active: bool("active").notNull(),
  note: text("note").notNull(),
  created_by: text("created_by").notNull(),
  created_at: text("created_at").notNull(),
});

export const overrides = sqliteTable("overrides", {
  id: text("id").primaryKey(),
  data: json<Override>("data").notNull(),
  clinician_id: text("clinician_id").notNull(),
  revoked_at: text("revoked_at"),
  revoked_by: text("revoked_by"),
});

/** The audit log: one row per match, with everything needed to explain and replay it. */
export const matchRuns = sqliteTable(
  "match_runs",
  {
    id: text("id").primaryKey(),
    created_at: text("created_at").notNull(),
    source: text("source").notNull(),
    patient_ref: text("patient_ref").notNull(),
    state: text("state").notNull(),
    appointment_type: text("appointment_type").notNull(),
    urgency_level: text("urgency_level").notNull(),
    config_version: integer("config_version").notNull(),
    result_count: integer("result_count").notNull(),
    top_clinician_id: text("top_clinician_id"),
    top_score: integer("top_score"),
    relaxed: json<string[]>("relaxed").notNull(),
    show_crisis_resources: bool("show_crisis_resources").notNull(),
    supply_gap: bool("supply_gap").notNull(),
    latency_ms: real("latency_ms").notNull(),
    /** Full record (intake, snapshots, every evaluation, results). */
    record: json<MatchRun>("record").notNull(),
  },
  (t) => [
    index("match_runs_created_at").on(t.created_at),
    index("match_runs_patient").on(t.patient_ref),
  ],
);

export const explanations = sqliteTable("explanations", {
  key: text("key").primaryKey(), // `${match_id}:${clinician_id}`
  match_id: text("match_id").notNull(),
  clinician_id: text("clinician_id").notNull(),
  text: text("text").notNull(),
  source: text("source").notNull(), // "llm" | "template"
  model: text("model"),
  created_at: text("created_at").notNull(),
});

export const bookings = sqliteTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    match_id: text("match_id").notNull(),
    patient_ref: text("patient_ref").notNull(),
    clinician_id: text("clinician_id").notNull(),
    slot_id: text("slot_id").notNull(),
    start: text("start").notNull(),
    end: text("end").notNull(),
    /** The appointment id in the (mock) external scheduling system. */
    external_appointment_id: text("external_appointment_id").notNull(),
    status: text("status").$type<BookingStatus>().notNull(),
    created_at: text("created_at").notNull(),
  },
  (t) => [index("bookings_patient").on(t.patient_ref)],
);

export const sessionFeedback = sqliteTable("session_feedback", {
  id: text("id").primaryKey(),
  booking_id: text("booking_id").notNull(),
  patient_ref: text("patient_ref").notNull(),
  clinician_id: text("clinician_id").notNull(),
  rating: integer("rating").notNull(),
  continue_with_clinician: text("continue_with_clinician")
    .$type<SessionFeedback["continue_with_clinician"]>()
    .notNull(),
  reasons: json<FeedbackReason[]>("reasons").notNull(),
  comment: text("comment"),
  decision: text("decision").$type<SwitchDecision>().notNull(),
  created_at: text("created_at").notNull(),
});

export const escalations = sqliteTable("escalations", {
  id: text("id").primaryKey(),
  data: json<Escalation>("data").notNull(),
  created_at: text("created_at").notNull(),
  status: text("status").notNull(),
});

// ── Mock scheduling service ─────────────────────────────────────────────────

export const schedulingSlots = sqliteTable(
  "scheduling_slots",
  {
    id: text("id").primaryKey(),
    clinician_id: text("clinician_id").notNull(),
    start: text("start").notNull(),
    end: text("end").notNull(),
    status: text("status").notNull(), // open | booked
  },
  (t) => [
    index("slots_clinician_start").on(t.clinician_id, t.start),
    index("slots_start").on(t.start),
  ],
);

export const schedulingAppointments = sqliteTable("scheduling_appointments", {
  id: text("id").primaryKey(),
  slot_id: text("slot_id").notNull(),
  clinician_id: text("clinician_id").notNull(),
  external_ref: text("external_ref").notNull(),
  status: text("status").notNull(), // booked | cancelled
  created_at: text("created_at").notNull(),
});
