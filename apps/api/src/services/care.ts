/**
 * After the match: booking, sessions, feedback and the controlled switching flow.
 *
 *  book → session happens → feedback (required) → switching rules decide:
 *    continue · encourage a second session · re-match unlocked · urgent re-match
 *
 * The switching rules themselves live in the engine (packages/engine/src/switching.ts).
 */
import { decideSwitch, escalationFor } from "@luna/engine";
import {
  type Booking,
  FEEDBACK_REASONS,
  labelOf,
  type SessionFeedback,
  type SwitchDecision,
} from "@luna/shared";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { bookings, clinicians, sessionFeedback } from "../db/schema";
import type { Deps } from "../deps";
import { newId } from "../lib/ids";
import { SchedulingError } from "../scheduling/client";
import { clinicianSource } from "../sources";
import { createMatch, getRun } from "./matching";

type Fail<R extends string> = { ok: false; reason: R };

// ── Booking ─────────────────────────────────────────────────────────────────

export async function createBooking(
  deps: Deps,
  input: { match_id: string; clinician_id: string; slot_id: string },
): Promise<
  | { ok: true; booking: Booking }
  | Fail<"match_not_found" | "not_in_results" | "slot_not_found" | "slot_taken">
> {
  const run = getRun(deps, input.match_id);
  if (!run) return { ok: false, reason: "match_not_found" };
  if (!run.results.some((r) => r.clinician_id === input.clinician_id)) {
    return { ok: false, reason: "not_in_results" };
  }
  return book(deps, { ...input, patient_ref: run.patient_ref });
}

/** Books the same clinician's next open slot (the patient's next session). */
export async function bookNextSession(deps: Deps, bookingId: string) {
  const previous = getBooking(deps, bookingId);
  if (!previous) return { ok: false as const, reason: "booking_not_found" as const };
  const now = deps.clock();
  const to = new Date(Date.parse(now) + 14 * 86_400_000).toISOString();
  const [next] = await deps.scheduling.openSlots([previous.clinician_id], now, to);
  if (!next) return { ok: false as const, reason: "no_openings" as const };
  return book(deps, {
    match_id: previous.match_id,
    clinician_id: previous.clinician_id,
    slot_id: next.id,
    patient_ref: previous.patient_ref,
  });
}

async function book(
  deps: Deps,
  input: { match_id: string; clinician_id: string; slot_id: string; patient_ref: string },
): Promise<{ ok: true; booking: Booking } | Fail<"slot_not_found" | "slot_taken">> {
  const id = newId("bk");
  let appointment: Awaited<ReturnType<Deps["scheduling"]["book"]>>;
  try {
    appointment = await deps.scheduling.book(input.slot_id, id);
  } catch (error) {
    if (error instanceof SchedulingError && error.status === 404)
      return { ok: false, reason: "slot_not_found" };
    if (error instanceof SchedulingError && error.status === 409)
      return { ok: false, reason: "slot_taken" };
    throw error;
  }
  if (appointment.clinician_id !== input.clinician_id) {
    await deps.scheduling.cancel(appointment.id);
    return { ok: false, reason: "slot_not_found" };
  }

  const booking: Booking = {
    id,
    slot_id: appointment.slot_id,
    clinician_id: input.clinician_id,
    match_id: input.match_id,
    patient_ref: input.patient_ref,
    start: appointment.start,
    end: appointment.end,
    status: "confirmed",
    created_at: deps.clock(),
  };

  deps.db.transaction((tx) => {
    const isNewRelationship = !tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.patient_ref, input.patient_ref),
          eq(bookings.clinician_id, input.clinician_id),
        ),
      )
      .get();

    if (isNewRelationship) {
      // The patient moved: free a caseload spot with their previous clinician(s).
      const previous = tx
        .select({ clinician_id: bookings.clinician_id })
        .from(bookings)
        .where(
          and(
            eq(bookings.patient_ref, input.patient_ref),
            ne(bookings.clinician_id, input.clinician_id),
            ne(bookings.status, "switched"),
            ne(bookings.status, "cancelled"),
          ),
        )
        .groupBy(bookings.clinician_id)
        .all();
      for (const { clinician_id } of previous) {
        tx.update(clinicians)
          .set({ active_patients: sql`max(0, ${clinicians.active_patients} - 1)` })
          .where(eq(clinicians.id, clinician_id))
          .run();
      }
      tx.update(bookings)
        .set({ status: "switched" })
        .where(
          and(
            eq(bookings.patient_ref, input.patient_ref),
            ne(bookings.clinician_id, input.clinician_id),
            ne(bookings.status, "cancelled"),
          ),
        )
        .run();
      // Load balancing signals: one more patient, one more recent match.
      tx.update(clinicians)
        .set({
          active_patients: sql`${clinicians.active_patients} + 1`,
          matches_last_7d: sql`${clinicians.matches_last_7d} + 1`,
          updated_at: booking.created_at,
        })
        .where(eq(clinicians.id, input.clinician_id))
        .run();
    }
    tx.insert(bookings)
      .values({ ...booking, external_appointment_id: appointment.id })
      .run();
  });

  return { ok: true, booking };
}

export function getBooking(deps: Deps, id: string): Booking | undefined {
  const row = deps.db.select().from(bookings).where(eq(bookings.id, id)).get();
  if (!row) return undefined;
  const { external_appointment_id: _, ...booking } = row;
  return booking;
}

/** Demo control: in real life the EHR tells us the session happened. */
export function completeSession(deps: Deps, id: string) {
  const booking = getBooking(deps, id);
  if (!booking) return { ok: false as const, reason: "booking_not_found" as const };
  if (booking.status === "confirmed") {
    deps.db.update(bookings).set({ status: "completed" }).where(eq(bookings.id, id)).run();
  }
  return {
    ok: true as const,
    booking: { ...booking, status: booking.status === "confirmed" ? "completed" : booking.status },
  };
}

// ── Feedback & switching ────────────────────────────────────────────────────

/** Feedback this patient has given about this clinician, oldest first. */
export function feedbackHistory(deps: Deps, patientRef: string, clinicianId: string) {
  return deps.db
    .select()
    .from(sessionFeedback)
    .where(
      and(
        eq(sessionFeedback.patient_ref, patientRef),
        eq(sessionFeedback.clinician_id, clinicianId),
      ),
    )
    .orderBy(asc(sessionFeedback.created_at), sql`rowid`)
    .all();
}

export function patientMessage(decision: SwitchDecision, clinicianFirstName: string): string {
  switch (decision) {
    case "continue":
      return `We're glad it's going well. Your next session with ${clinicianFirstName} is easy to book.`;
    case "encourage_second_session":
      return `Thank you for telling us. First sessions can feel uncertain, and a second one often helps you both settle in. If it still doesn't feel right after that, we'll help you find someone new.`;
    case "rematch_unlocked":
      return `Thank you for giving it another try. Let's find you a better fit. A Care Navigator has been told and may reach out to help.`;
    case "urgent_rematch":
      return `Thank you for telling us. You won't be matched with ${clinicianFirstName} again, and a Care Navigator will contact you shortly. If you are in crisis, call or text 988.`;
  }
}

export async function submitFeedback(deps: Deps, input: SessionFeedback) {
  const booking = getBooking(deps, input.booking_id);
  if (!booking) return { ok: false as const, reason: "booking_not_found" as const };
  if (booking.status !== "completed" && booking.status !== "switched") {
    return { ok: false as const, reason: "session_not_completed" as const };
  }
  const already = deps.db
    .select({ id: sessionFeedback.id })
    .from(sessionFeedback)
    .where(eq(sessionFeedback.booking_id, booking.id))
    .get();
  if (already) return { ok: false as const, reason: "feedback_exists" as const };

  const history = [...feedbackHistory(deps, booking.patient_ref, booking.clinician_id), input];
  const decision = decideSwitch(history);
  const now = deps.clock();

  deps.db
    .insert(sessionFeedback)
    .values({
      id: newId("fb"),
      booking_id: booking.id,
      patient_ref: booking.patient_ref,
      clinician_id: booking.clinician_id,
      rating: input.rating,
      continue_with_clinician: input.continue_with_clinician,
      reasons: input.reasons,
      comment: input.comment ?? null,
      decision,
      created_at: now,
    })
    .run();

  const clinician = clinicianSource.byId(deps.db, booking.clinician_id);
  const priority = escalationFor(decision);
  const escalation = priority
    ? await deps.escalations.raise({
        type: decision === "urgent_rematch" ? "safety_concern" : "rematch_requested",
        priority,
        patient_ref: booking.patient_ref,
        // The free-text comment stays in our database; the alert carries reasons only.
        summary: `${decision === "urgent_rematch" ? "Safety concern" : "Re-match requested"} about ${clinician?.full_name ?? booking.clinician_id} after ${history.length} session(s). Rating ${input.rating}/5. Reasons: ${input.reasons.map((r) => labelOf(FEEDBACK_REASONS, r)).join(", ") || "none given"}.`,
      })
    : null;

  return {
    ok: true as const,
    decision,
    can_rematch: decision === "rematch_unlocked" || decision === "urgent_rematch",
    sessions_with_clinician: history.length,
    message: patientMessage(decision, clinician?.full_name.split(" ")[0] ?? "your clinician"),
    escalation_id: escalation?.id ?? null,
  };
}

/** Where this patient stands with this booking's clinician. */
export function switchState(deps: Deps, booking: Booking) {
  const history = feedbackHistory(deps, booking.patient_ref, booking.clinician_id);
  const latest = history.at(-1)?.decision ?? null;
  return {
    sessions_with_feedback: history.length,
    latest_decision: latest,
    can_rematch: latest === "rematch_unlocked" || latest === "urgent_rematch",
    feedback_due:
      booking.status === "completed" && !history.some((f) => f.booking_id === booking.id),
  };
}

// ── Re-match ────────────────────────────────────────────────────────────────

/**
 * Re-match only after the switching rules unlock it. The patient's previous clinicians are
 * never shown again; the original preferences are reused.
 */
export async function rematch(deps: Deps, bookingId: string) {
  const booking = getBooking(deps, bookingId);
  if (!booking) return { ok: false as const, reason: "booking_not_found" as const };
  if (!switchState(deps, booking).can_rematch)
    return { ok: false as const, reason: "rematch_locked" as const };

  const original = getRun(deps, booking.match_id);
  if (!original) return { ok: false as const, reason: "booking_not_found" as const };

  const seen = deps.db
    .selectDistinct({ id: bookings.clinician_id })
    .from(bookings)
    .where(eq(bookings.patient_ref, booking.patient_ref))
    .all()
    .map((r) => r.id);

  const run = await createMatch(deps, original.intake, {
    source: "rematch",
    patient_ref: booking.patient_ref,
    context: { exclude_clinician_ids: seen },
  });
  return { ok: true as const, run };
}

/** Continuity of care: a returning patient's current clinician, if the relationship is healthy. */
export function currentClinicianFor(deps: Deps, patientRef: string): string | undefined {
  const latest = deps.db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.patient_ref, patientRef),
        ne(bookings.status, "cancelled"),
        ne(bookings.status, "switched"),
      ),
    )
    .orderBy(sql`${bookings.created_at} desc`)
    .get();
  if (!latest) return undefined;
  const state = switchState(deps, latest);
  return state.can_rematch ? undefined : latest.clinician_id;
}
