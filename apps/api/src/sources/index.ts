/**
 * Data sources: where the engine's inputs come from.
 *
 * The engine never touches storage. The API gathers its inputs through these small
 * interfaces, so moving from SQLite to Postgres, or from the mock scheduling feed to a
 * data lake / EHR stream, means writing a new implementation here, not changing the engine.
 */
import { buildAvailabilitySnapshot, HORIZON_DAYS } from "@luna/engine";
import type {
  AvailabilitySnapshot,
  Clinician,
  EngineConfig,
  LoadSnapshot,
  Override,
  StateCode,
} from "@luna/shared";
import { desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { clinicians, engineConfigs, overrides } from "../db/schema";
import type { SchedulingClient } from "../scheduling/client";

// ── Clinicians ──────────────────────────────────────────────────────────────

type ClinicianRow = typeof clinicians.$inferSelect;

/** A clinician's static profile merged with their live load. */
export function toClinician(row: ClinicianRow): Clinician {
  return {
    ...row.profile,
    active_patients: row.active_patients,
    matches_last_7d: row.matches_last_7d,
    accepting_new_patients: row.accepting_new_patients,
  };
}

export function loadOf(c: Clinician): LoadSnapshot {
  return {
    active_patients: c.active_patients,
    matches_last_7d: c.matches_last_7d,
    accepting_new_patients: c.accepting_new_patients,
  };
}

export const clinicianSource = {
  /** Everyone licensed in the state. Appointment type and capacity are checked by the engine. */
  licensedIn(db: Db, state: StateCode): Clinician[] {
    return db
      .select()
      .from(clinicians)
      .where(
        sql`exists (select 1 from json_each(${clinicians.profile}, '$.licensed_states') where value = ${state})`,
      )
      .orderBy(clinicians.id)
      .all()
      .map(toClinician);
  },

  all(db: Db): Clinician[] {
    return db.select().from(clinicians).orderBy(clinicians.id).all().map(toClinician);
  },

  byIds(db: Db, ids: string[]): Clinician[] {
    if (ids.length === 0) return [];
    return db.select().from(clinicians).where(inArray(clinicians.id, ids)).all().map(toClinician);
  },

  byId(db: Db, id: string): Clinician | undefined {
    const row = db.select().from(clinicians).where(eq(clinicians.id, id)).get();
    return row && toClinician(row);
  },
};

// ── Availability (live, from the scheduling service) ────────────────────────

export async function availabilitySnapshot(
  scheduling: SchedulingClient,
  clinicianIds: string[],
  asOf: string,
  patientTimezone: string,
): Promise<AvailabilitySnapshot> {
  const to = new Date(Date.parse(asOf) + HORIZON_DAYS * 86_400_000).toISOString();
  const slots = await scheduling.openSlots(clinicianIds, asOf, to);
  return buildAvailabilitySnapshot(clinicianIds, slots, asOf, patientTimezone);
}

// ── Engine configuration (versioned weights) ────────────────────────────────

export const configSource = {
  active(db: Db): { version: number; config: EngineConfig } {
    const row = db.select().from(engineConfigs).where(eq(engineConfigs.active, true)).get();
    if (!row) throw new Error("No active engine configuration. Run the seed.");
    return { version: row.version, config: row.config };
  },

  byVersion(db: Db, version: number) {
    return db.select().from(engineConfigs).where(eq(engineConfigs.version, version)).get();
  },

  history(db: Db) {
    return db.select().from(engineConfigs).orderBy(desc(engineConfigs.version)).all();
  },
};

// ── Overrides ───────────────────────────────────────────────────────────────

export const overrideSource = {
  /** Overrides not revoked and not expired at `asOf`. Scope is checked per match by the engine. */
  inForce(db: Db, asOf: string): Override[] {
    return db
      .select()
      .from(overrides)
      .where(isNull(overrides.revoked_at))
      .all()
      .map((row) => row.data)
      .filter((o) => o.created_at <= asOf && (o.expires_at === null || o.expires_at > asOf));
  },
};
