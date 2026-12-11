/**
 * Loads the mock data from /data/*.json into SQLite.
 *
 * Runs on first boot (empty database) and from the ops console's "Reset demo data".
 * Everything here is deterministic except the clock, so a reset always gives the same world.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  type Clinician,
  ClinicianListSchema,
  DEFAULT_ENGINE_CONFIG,
  type Override,
} from "@luna/shared";
import { existingCaseload, topUpSlots } from "../scheduling/service";
import type { Db } from "./client";
import * as t from "./schema";

const ROSTER_PATH = fileURLToPath(new URL("../../../../data/clinicians.json", import.meta.url));

export function loadRoster(): Clinician[] {
  return ClinicianListSchema.parse(JSON.parse(readFileSync(ROSTER_PATH, "utf8")));
}

export function isSeeded(db: Db): boolean {
  return db.select({ id: t.clinicians.id }).from(t.clinicians).limit(1).get() !== undefined;
}

/** Wipes every table and loads the demo world. */
export function seedDatabase(db: Db, now: string) {
  const roster = loadRoster();

  db.transaction((tx) => {
    for (const table of [
      t.clinicians,
      t.engineConfigs,
      t.overrides,
      t.matchRuns,
      t.explanations,
      t.bookings,
      t.sessionFeedback,
      t.escalations,
      t.schedulingSlots,
      t.schedulingAppointments,
    ]) {
      tx.delete(table).run();
    }

    for (const clinician of roster) {
      tx.insert(t.clinicians)
        .values({
          id: clinician.id,
          full_name: clinician.full_name,
          role: clinician.role,
          profile: clinician,
          active_patients: clinician.active_patients,
          matches_last_7d: clinician.matches_last_7d,
          accepting_new_patients: clinician.accepting_new_patients,
          updated_at: now,
        })
        .run();
    }

    tx.insert(t.engineConfigs)
      .values({
        version: 1,
        config: DEFAULT_ENGINE_CONFIG,
        active: true,
        note: "Initial weights: insurance and availability are high priority, per the brief.",
        created_by: "seed",
        created_at: now,
      })
      .run();

    for (const override of demoOverrides(roster, now)) {
      tx.insert(t.overrides)
        .values({ id: override.id, data: override, clinician_id: override.clinician_id })
        .run();
    }
  });

  // Existing caseload: about 40% of each clinician's next two weeks is already booked.
  topUpSlots(db, roster, now, existingCaseload);
}

/** Two realistic overrides so the ops console has something to show on day one. */
function demoOverrides(roster: Clinician[], now: string): Override[] {
  const inDays = (days: number) => new Date(Date.parse(now) + days * 86_400_000).toISOString();
  const onLeave = roster.find((c) => c.accepting_new_patients && c.licensed_states.includes("NY"));
  const newHire = [...roster]
    .filter((c) => c.accepting_new_patients && c.languages.includes("spanish"))
    .sort((a, b) => a.active_patients - b.active_patients || a.id.localeCompare(b.id))[0];

  const overrides: Override[] = [];
  if (onLeave) {
    overrides.push({
      id: "ovr_demo_leave",
      type: "pause_new_matches",
      clinician_id: onLeave.id,
      scope: {},
      reason: "Parental leave; existing patients covered by the care team.",
      created_by: "ops-demo",
      created_at: now,
      expires_at: inDays(28),
    });
  }
  if (newHire) {
    overrides.push({
      id: "ovr_demo_ramp",
      type: "boost",
      clinician_id: newHire.id,
      boost_points: 3,
      scope: {},
      reason: "New bilingual hire ramping up their caseload.",
      created_by: "ops-demo",
      created_at: now,
      expires_at: inDays(21),
    });
  }
  return overrides;
}
