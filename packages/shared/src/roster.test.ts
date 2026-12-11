/**
 * Integrity checks for the mock roster in /data/clinicians.json.
 * If someone edits the JSON by hand (or regenerates it), these catch impossible data.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ClinicianListSchema } from "./schemas/clinician";
import { INSURERS, ROLE_FOR_APPOINTMENT, STATES, type StateCode } from "./vocabulary";

const roster = ClinicianListSchema.parse(
  JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../data/clinicians.json"), "utf8")),
);

describe("mock clinician roster", () => {
  it("has unique ids and names", () => {
    expect(new Set(roster.map((c) => c.id)).size).toBe(roster.length);
    expect(new Set(roster.map((c) => c.full_name)).size).toBe(roster.length);
  });

  it("only offers appointment types that match the clinician's role", () => {
    for (const c of roster) {
      for (const type of c.appointment_types) expect(ROLE_FOR_APPOINTMENT[type]).toBe(c.role);
    }
  });

  it("only accepts state-specific plans in states where the clinician is licensed", () => {
    for (const c of roster) {
      for (const id of c.insurances) {
        const insurer = INSURERS.find((i) => i.id === id);
        if (!insurer || insurer.states === "all") continue;
        const states = insurer.states as readonly StateCode[];
        expect(
          c.licensed_states.some((s) => states.includes(s)),
          `${c.id} ${id}`,
        ).toBe(true);
      }
    }
  });

  it("never marks a clinician at capacity as accepting new patients", () => {
    for (const c of roster) {
      if (c.active_patients >= c.max_active_patients) expect(c.accepting_new_patients).toBe(false);
    }
  });

  it("has well-formed, non-overlapping weekly schedules", () => {
    for (const c of roster) {
      const blocks = [...c.schedule].sort(
        (a, b) => a.day - b.day || a.start.localeCompare(b.start),
      );
      blocks.forEach((block, i) => {
        expect(block.start < block.end, `${c.id} block ${i}`).toBe(true);
        const next = blocks[i + 1];
        if (next && next.day === block.day) expect(next.start >= block.end).toBe(true);
      });
    }
  });

  it("covers every state with therapy", () => {
    for (const state of STATES) {
      const therapists = roster.filter(
        (c) => c.role === "therapist" && c.licensed_states.includes(state.id),
      );
      expect(therapists.length, state.id).toBeGreaterThan(0);
    }
  });

  it("has a deliberate medication supply gap in Alaska only (demo scenario)", () => {
    for (const state of STATES) {
      const prescribers = roster.filter(
        (c) => c.role === "prescriber" && c.licensed_states.includes(state.id),
      );
      if (state.id === "AK") expect(prescribers).toHaveLength(0);
      else expect(prescribers.length, state.id).toBeGreaterThan(0);
    }
  });
});
