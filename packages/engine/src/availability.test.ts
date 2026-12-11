import type { Slot } from "@luna/shared";
import { describe, expect, it } from "vitest";
import { expandSchedule, summarizeAvailability, timeSlotsOf } from "./availability";
import { availabilityPhrase } from "./explain";
import { AS_OF, hoursFromNow, makeClinician } from "./test-fixtures";

const NY = "America/New_York";

describe("timeSlotsOf (in the patient's timezone)", () => {
  it("classifies the same instant differently across time zones", () => {
    const mondayEvening = "2026-12-14T23:00:00Z"; // 6 PM New York, 3 PM Los Angeles
    expect(timeSlotsOf(mondayEvening, NY)).toEqual(["evening"]);
    expect(timeSlotsOf(mondayEvening, "America/Los_Angeles")).toEqual(["afternoon"]);
  });

  it("puts Saturday and Sunday slots in the weekend window only", () => {
    expect(timeSlotsOf("2026-12-19T15:00:00Z", NY)).toEqual(["weekend"]);
  });
});

describe("summarizeAvailability", () => {
  const slot = (hours: number, status: Slot["status"] = "open"): Slot => ({
    id: `s${hours}`,
    clinician_id: "clin_001",
    start: hoursFromNow(hours),
    end: hoursFromNow(hours + 1),
    status,
  });

  it("finds the earliest open future slot, ignoring booked, past and far-future ones", () => {
    const summary = summarizeAvailability(
      [slot(-2), slot(3, "booked"), slot(30), slot(8), slot(24 * 20)],
      AS_OF,
      NY,
    );
    expect(summary.next_available_at).toBe(hoursFromNow(8));
  });

  it("lists the patient time windows with openings, in a stable order", () => {
    // +8h = 6 PM Monday (evening), +24h = 10 AM Tuesday (morning)
    const summary = summarizeAvailability([slot(8), slot(24)], AS_OF, NY);
    expect(summary.open_time_slots).toEqual(["morning", "evening"]);
  });

  it("returns no availability when nothing is open", () => {
    expect(summarizeAvailability([], AS_OF, NY)).toEqual({
      next_available_at: null,
      open_time_slots: [],
    });
  });
});

describe("expandSchedule (mock calendar)", () => {
  it("creates hourly slots from the weekly template, only after the start time", () => {
    // AS_OF is Monday 10:00 in New York. Template: Mondays 9–12.
    const clinician = makeClinician({ schedule: [{ day: 1, start: "09:00", end: "12:00" }] });
    const slots = expandSchedule(clinician, AS_OF, 8);
    expect(slots.map((s) => s.start)).toEqual([
      "2026-12-14T16:00:00Z", // today 11:00 (09:00 and 10:00 have started)
      "2026-12-21T14:00:00Z", // next Monday 09:00
      "2026-12-21T15:00:00Z",
      "2026-12-21T16:00:00Z",
    ]);
  });

  it("respects daylight saving time", () => {
    const clinician = makeClinician({ schedule: [{ day: 1, start: "09:00", end: "10:00" }] });
    const slots = expandSchedule(clinician, "2026-03-06T12:00:00Z", 5);
    expect(slots[0]?.start).toBe("2026-03-09T13:00:00Z"); // 9 AM EDT after the March 8 change
  });
});

describe("availabilityPhrase", () => {
  it.each([
    [0.5, "Available within the hour"],
    [3, "Available today at 1:00 PM"],
    [24, "Available tomorrow at 10:00 AM"],
    [72, "Available Thursday at 10:00 AM"],
    [24 * 9, "Next opening Wed, Dec 23"],
  ])("%s hours ahead → %s", (hours, phrase) => {
    expect(availabilityPhrase(hoursFromNow(hours), AS_OF, NY)).toBe(phrase);
  });

  it("handles no availability", () => {
    expect(availabilityPhrase(null, AS_OF, NY)).toBe("No openings in the next 2 weeks");
  });
});
