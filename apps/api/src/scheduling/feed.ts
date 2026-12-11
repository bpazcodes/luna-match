/**
 * Live availability feed (simulated).
 *
 * In production, availability changes arrive from the EHR / scheduling vendor (webhooks,
 * CDC from a data lake). Here a simulator plays that role: every few seconds the outside
 * world changes, and the next match sees it.
 *
 *  - another patient books an open slot
 *  - a patient cancels and a slot reopens
 *  - a clinician opens a same-day slot (this is what makes "Available within the hour" happen)
 *
 * The feed writes to the scheduling service's own tables: it *is* the external world.
 */
import { EventEmitter } from "node:events";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { clinicians, schedulingSlots } from "../db/schema";
import { topUpSlots } from "./service";

export const FEED_EVENT_TYPES = ["slot_booked", "slot_reopened", "same_day_opening"] as const;

export interface FeedEvent {
  id: number;
  at: string;
  type: (typeof FEED_EVENT_TYPES)[number];
  clinician_id: string;
  clinician_name: string;
  slot_start: string;
  message: string;
}

const RECENT_LIMIT = 50;
const HOUR_MS = 3_600_000;

export class AvailabilityFeed {
  private readonly emitter = new EventEmitter();
  private timer: NodeJS.Timeout | null = null;
  private recent: FeedEvent[] = [];
  private nextId = 1;
  private lastTopUp = 0;

  constructor(
    private readonly db: Db,
    private readonly clock: () => string,
    private readonly intervalMs: number,
    private readonly random: () => number = Math.random,
  ) {
    this.emitter.setMaxListeners(100);
  }

  get running() {
    return this.timer !== null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), this.intervalMs);
    this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  status() {
    return { running: this.running, interval_ms: this.intervalMs, recent: this.recent };
  }

  /** Subscribe to events (used by the SSE stream). Returns an unsubscribe function. */
  subscribe(listener: (event: FeedEvent) => void): () => void {
    this.emitter.on("event", listener);
    return () => this.emitter.off("event", listener);
  }

  /** One step of the simulation. Public so tests and the ops console can trigger it. */
  tick(): FeedEvent | null {
    const now = this.clock();
    this.keepHorizonFilled(now);

    const roll = this.random();
    const event =
      roll < 0.4
        ? this.bookRandomSlot(now)
        : roll < 0.8
          ? this.reopenRandomSlot(now)
          : this.openSameDaySlot(now);
    if (event) this.publish(event);
    return event;
  }

  private bookRandomSlot(now: string) {
    const slot = this.randomSlot("open", now, hoursAfter(now, 72));
    if (!slot) return null;
    this.setStatus(slot.id, "booked");
    return this.event(
      "slot_booked",
      slot,
      `${slot.name}'s ${formatTime(slot.start)} slot was just booked`,
    );
  }

  private reopenRandomSlot(now: string) {
    const slot = this.randomSlot("booked", now, hoursAfter(now, 72));
    if (!slot) return null;
    this.setStatus(slot.id, "open");
    return this.event(
      "slot_reopened",
      slot,
      `A cancellation opened ${slot.name}'s ${formatTime(slot.start)} slot`,
    );
  }

  /** A clinician adds an extra hour starting soon (rounded up to the next quarter hour). */
  private openSameDaySlot(now: string) {
    const accepting = this.db
      .select({ id: clinicians.id, name: clinicians.full_name })
      .from(clinicians)
      .where(eq(clinicians.accepting_new_patients, true))
      .all();
    const pick = accepting[Math.floor(this.random() * accepting.length)];
    if (!pick) return null;

    const quarter = 15 * 60_000;
    const startMs = Math.ceil((Date.parse(now) + 20 * 60_000) / quarter) * quarter;
    const slot = {
      id: `slot_${pick.id}_${startMs}`,
      clinician_id: pick.id,
      start: new Date(startMs).toISOString(),
      end: new Date(startMs + HOUR_MS).toISOString(),
      status: "open" as const,
    };
    const inserted = this.db
      .insert(schedulingSlots)
      .values(slot)
      .onConflictDoNothing()
      .run().changes;
    if (inserted === 0) return null;
    return this.event(
      "same_day_opening",
      { ...slot, name: pick.name },
      `${pick.name} just opened a slot at ${formatTime(slot.start)}`,
    );
  }

  private randomSlot(status: "open" | "booked", from: string, to: string) {
    return this.db
      .select({
        id: schedulingSlots.id,
        clinician_id: schedulingSlots.clinician_id,
        start: schedulingSlots.start,
        name: clinicians.full_name,
      })
      .from(schedulingSlots)
      .innerJoin(clinicians, eq(clinicians.id, schedulingSlots.clinician_id))
      .where(
        and(
          eq(schedulingSlots.status, status),
          gt(schedulingSlots.start, from),
          lt(schedulingSlots.start, to),
        ),
      )
      .orderBy(sql`random()`)
      .limit(1)
      .get();
  }

  private setStatus(slotId: string, status: "open" | "booked") {
    this.db.update(schedulingSlots).set({ status }).where(eq(schedulingSlots.id, slotId)).run();
  }

  /** Roll the two-week window forward about once an hour. */
  private keepHorizonFilled(now: string) {
    const nowMs = Date.parse(now);
    if (nowMs - this.lastTopUp < HOUR_MS) return;
    this.lastTopUp = nowMs;
    const roster = this.db.select({ profile: clinicians.profile }).from(clinicians).all();
    topUpSlots(
      this.db,
      roster.map((r) => r.profile),
      now,
    );
  }

  private event(
    type: FeedEvent["type"],
    slot: { clinician_id: string; start: string; name: string },
    message: string,
  ): FeedEvent {
    return {
      id: this.nextId++,
      at: this.clock(),
      type,
      clinician_id: slot.clinician_id,
      clinician_name: slot.name,
      slot_start: slot.start,
      message,
    };
  }

  private publish(event: FeedEvent) {
    this.recent = [event, ...this.recent].slice(0, RECENT_LIMIT);
    this.emitter.emit("event", event);
  }
}

function hoursAfter(iso: string, hours: number) {
  return new Date(Date.parse(iso) + hours * HOUR_MS).toISOString();
}

/** "Tue 3:00 PM" in Eastern time, for the ops ticker. */
function formatTime(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
}
