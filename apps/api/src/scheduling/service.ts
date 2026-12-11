/**
 * The mock scheduling service: a stand-in for an external calendar vendor.
 *
 * It owns its own tables and is reached only through its HTTP API (routes.ts) with its own
 * API key, so swapping in a real vendor means rewriting client.ts and nothing else.
 */
import { expandSchedule, HORIZON_DAYS } from "@luna/engine";
import type { Clinician, Slot } from "@luna/shared";
import { and, asc, eq, gt, inArray, lt } from "drizzle-orm";
import type { Db } from "../db/client";
import { schedulingAppointments, schedulingSlots } from "../db/schema";
import { newId } from "../lib/ids";

export interface SlotQuery {
  clinicianIds?: string[];
  from: string;
  to: string;
  status?: Slot["status"];
}

export function listSlots(db: Db, query: SlotQuery): Slot[] {
  const filters = [gt(schedulingSlots.start, query.from), lt(schedulingSlots.start, query.to)];
  if (query.clinicianIds) filters.push(inArray(schedulingSlots.clinician_id, query.clinicianIds));
  if (query.status) filters.push(eq(schedulingSlots.status, query.status));
  return db
    .select()
    .from(schedulingSlots)
    .where(and(...filters))
    .orderBy(asc(schedulingSlots.start))
    .all() as Slot[];
}

export interface Appointment {
  id: string;
  slot_id: string;
  clinician_id: string;
  start: string;
  end: string;
  status: "booked" | "cancelled";
}

export type BookResult =
  | { ok: true; appointment: Appointment }
  | { ok: false; reason: "slot_not_found" | "slot_taken" };

/** Books an open slot. Runs in a transaction so two patients can't take the same slot. */
export function bookSlot(db: Db, slotId: string, externalRef: string, now: string): BookResult {
  return db.transaction((tx) => {
    const slot = tx.select().from(schedulingSlots).where(eq(schedulingSlots.id, slotId)).get();
    if (!slot) return { ok: false, reason: "slot_not_found" };
    if (slot.status !== "open" || slot.start <= now) return { ok: false, reason: "slot_taken" };

    tx.update(schedulingSlots)
      .set({ status: "booked" })
      .where(eq(schedulingSlots.id, slotId))
      .run();
    const appointment = {
      id: newId("appt"),
      slot_id: slot.id,
      clinician_id: slot.clinician_id,
      external_ref: externalRef,
      status: "booked",
      created_at: now,
    };
    tx.insert(schedulingAppointments).values(appointment).run();
    return {
      ok: true,
      appointment: { ...appointment, start: slot.start, end: slot.end, status: "booked" as const },
    };
  });
}

/** Cancels an appointment and reopens its slot. */
export function cancelAppointment(db: Db, appointmentId: string): boolean {
  return db.transaction((tx) => {
    const appt = tx
      .select()
      .from(schedulingAppointments)
      .where(eq(schedulingAppointments.id, appointmentId))
      .get();
    if (!appt || appt.status === "cancelled") return false;
    tx.update(schedulingAppointments)
      .set({ status: "cancelled" })
      .where(eq(schedulingAppointments.id, appointmentId))
      .run();
    tx.update(schedulingSlots)
      .set({ status: "open" })
      .where(eq(schedulingSlots.id, appt.slot_id))
      .run();
    return true;
  });
}

/**
 * Makes sure every clinician has slots for the next two weeks, from their weekly template.
 * Existing slots keep their status. `prebook` decides whether a new slot starts out booked
 * (existing caseload), deterministically per slot, so a fresh database always looks the same.
 */
export function topUpSlots(
  db: Db,
  clinicians: readonly Pick<Clinician, "id" | "schedule" | "timezone">[],
  from: string,
  prebook: (slotId: string) => boolean = () => false,
): number {
  const rows = clinicians.flatMap((c) =>
    expandSchedule(c, from, HORIZON_DAYS + 1).map((slot) => ({
      ...slot,
      status: prebook(slot.id) ? ("booked" as const) : ("open" as const),
    })),
  );
  let inserted = 0;
  db.transaction((tx) => {
    for (const row of rows) {
      inserted += tx.insert(schedulingSlots).values(row).onConflictDoNothing().run().changes;
    }
  });
  return inserted;
}

/** Deterministic "is this slot already taken by an existing patient?" (~40% of slots). */
export function existingCaseload(slotId: string): boolean {
  let hash = 0;
  for (const char of slotId) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) % 10 < 4;
}
