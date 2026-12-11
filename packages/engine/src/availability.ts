/**
 * Availability utilities: turn concrete slots into what the engine needs to know
 * ("when is the next opening?" and "which of the patient's time windows have openings?").
 *
 * All time math uses Temporal (built into Node 26) so time zones and daylight saving are exact.
 */
import {
  type AvailabilitySnapshot,
  type Clinician,
  type Slot,
  TIME_SLOTS,
  type TimeSlot,
} from "@luna/shared";

/** How far ahead we look for time-window matches. */
export const HORIZON_DAYS = 14;

export interface ClinicianAvailability {
  next_available_at: string | null;
  open_time_slots: TimeSlot[];
}

/** The patient time windows (morning, evening, weekend…) a slot falls into, in the patient's timezone. */
export function timeSlotsOf(startIso: string, patientTimezone: string): TimeSlot[] {
  const local = Temporal.Instant.from(startIso).toZonedDateTimeISO(patientTimezone);
  const isWeekend = local.dayOfWeek >= 6; // Temporal: Monday = 1 … Sunday = 7
  return TIME_SLOTS.filter((window) => {
    if (window.weekend !== isWeekend) return false;
    return local.hour >= window.startHour && local.hour < window.endHour;
  }).map((window) => window.id);
}

/** Summarizes one clinician's open slots as of `asOf`. */
export function summarizeAvailability(
  slots: readonly Slot[],
  asOf: string,
  patientTimezone: string,
): ClinicianAvailability {
  const now = Temporal.Instant.from(asOf);
  const horizon = now.add({ hours: HORIZON_DAYS * 24 });

  const upcoming = slots
    .filter((slot) => slot.status === "open")
    .filter((slot) => {
      const start = Temporal.Instant.from(slot.start);
      return (
        Temporal.Instant.compare(start, now) > 0 && Temporal.Instant.compare(start, horizon) < 0
      );
    })
    .sort((a, b) =>
      Temporal.Instant.compare(Temporal.Instant.from(a.start), Temporal.Instant.from(b.start)),
    );

  const windows = new Set<TimeSlot>();
  for (const slot of upcoming)
    for (const w of timeSlotsOf(slot.start, patientTimezone)) windows.add(w);

  return {
    next_available_at: upcoming[0]?.start ?? null,
    open_time_slots: TIME_SLOTS.map((t) => t.id).filter((id) => windows.has(id)),
  };
}

/** Builds the snapshot the engine scores against (and that the audit log stores for replay). */
export function buildAvailabilitySnapshot(
  clinicianIds: readonly string[],
  slots: readonly Slot[],
  asOf: string,
  patientTimezone: string,
): AvailabilitySnapshot {
  const byClinician = new Map<string, Slot[]>();
  for (const slot of slots) {
    const list = byClinician.get(slot.clinician_id) ?? [];
    list.push(slot);
    byClinician.set(slot.clinician_id, list);
  }
  const snapshot: AvailabilitySnapshot = {};
  for (const id of clinicianIds) {
    snapshot[id] = summarizeAvailability(byClinician.get(id) ?? [], asOf, patientTimezone);
  }
  return snapshot;
}

/** Hours from `asOf` until `iso` (negative if in the past). */
export function hoursUntil(iso: string, asOf: string): number {
  const ms =
    Temporal.Instant.from(iso).epochMilliseconds - Temporal.Instant.from(asOf).epochMilliseconds;
  return ms / 3_600_000;
}

/**
 * Expands a clinician's weekly schedule into concrete 60-minute slots, starting at the
 * next full hour after `fromIso`, for `days` days. Used by the mock scheduling service
 * to stand in for a real calendar. Deterministic: slot ids derive from clinician + start time.
 */
export function expandSchedule(
  clinician: Pick<Clinician, "id" | "schedule" | "timezone">,
  fromIso: string,
  days: number,
): Slot[] {
  const from = Temporal.Instant.from(fromIso);
  const firstDay = from.toZonedDateTimeISO(clinician.timezone).toPlainDate();
  const slots: Slot[] = [];

  for (let offset = 0; offset < days; offset++) {
    const date = firstDay.add({ days: offset });
    const weekday = date.dayOfWeek % 7; // schedule uses 0 = Sunday
    for (const block of clinician.schedule.filter((b) => b.day === weekday)) {
      const startHour = Number(block.start.slice(0, 2));
      const endHour = Number(block.end.slice(0, 2));
      for (let hour = startHour; hour < endHour; hour++) {
        const start = date
          .toZonedDateTime({ timeZone: clinician.timezone, plainTime: { hour } })
          .toInstant();
        if (Temporal.Instant.compare(start, from) <= 0) continue;
        const end = start.add({ minutes: 60 });
        slots.push({
          id: `slot_${clinician.id}_${start.epochMilliseconds}`,
          clinician_id: clinician.id,
          start: start.toString(),
          end: end.toString(),
          status: "open",
        });
      }
    }
  }
  return slots;
}
