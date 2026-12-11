/** Booking through the mock scheduling service, feedback and the controlled switching flow. */
import { describe, expect, it } from "vitest";
import { buildTestApp, intake } from "./test-helpers";

async function matchAndBook(api: ReturnType<typeof buildTestApp>) {
  const match = (await api.post("/match", intake)).json;
  const top = match.results[0];
  const clinician = (await api.get(`/clinicians/${top.clinician_id}`)).json;
  const slot = clinician.open_slots[0];
  const booking = await api.post("/bookings", {
    match_id: match.match_id,
    clinician_id: top.clinician_id,
    slot_id: slot.id,
  });
  return { match, top, clinician, slot, booking };
}

const unsure = { rating: 3, continue_with_clinician: "unsure", reasons: [] };
const unhappy = { rating: 2, continue_with_clinician: "no", reasons: ["not_heard"] };

describe("booking (mock scheduling service)", () => {
  it("books a slot, which then disappears from availability and adds to caseload", async () => {
    const api = buildTestApp();
    const { clinician, slot, booking } = await matchAndBook(api);
    expect(booking.status).toBe(201);
    expect(booking.json).toMatchObject({
      status: "confirmed",
      slot_id: slot.id,
      start: slot.start,
    });

    const after = (await api.get(`/clinicians/${clinician.id}`)).json;
    expect(after.open_slots.map((s: { id: string }) => s.id)).not.toContain(slot.id);
    expect(after.active_patients).toBe(clinician.active_patients + 1);
    expect(after.matches_last_7d).toBe(clinician.matches_last_7d + 1);
  });

  it("refuses a slot someone else just took", async () => {
    const api = buildTestApp();
    const { match, top, slot } = await matchAndBook(api);
    const again = await api.post("/bookings", {
      match_id: match.match_id,
      clinician_id: top.clinician_id,
      slot_id: slot.id,
    });
    expect(again.status).toBe(409);
  });

  it("only books clinicians from the match", async () => {
    const api = buildTestApp();
    const { match, slot } = await matchAndBook(api);
    const res = await api.post("/bookings", {
      match_id: match.match_id,
      clinician_id: "clin_999",
      slot_id: slot.id,
    });
    expect(res.status).toBe(422);
  });

  it("the scheduling service requires its own API key", async () => {
    const api = buildTestApp();
    const res = await api.get(
      "/mock-scheduling/v1/slots?from=2026-12-14T00:00:00Z&to=2026-12-15T00:00:00Z",
    );
    expect(res.status).toBe(401);
  });
});

describe("switching flow", () => {
  it("asks for feedback only after the session", async () => {
    const api = buildTestApp();
    const { booking } = await matchAndBook(api);
    const early = await api.post("/feedback", { booking_id: booking.json.id, ...unsure });
    expect(early.status).toBe(409);
  });

  it("unclear first session → encourage a second; re-match stays locked", async () => {
    const api = buildTestApp();
    const { booking } = await matchAndBook(api);
    await api.post(`/bookings/${booking.json.id}/complete`);
    const res = await api.post("/feedback", { booking_id: booking.json.id, ...unsure });
    expect(res.json).toMatchObject({ decision: "encourage_second_session", can_rematch: false });
    expect((await api.post("/rematch", { booking_id: booking.json.id })).status).toBe(409);
  });

  it("two dissatisfied sessions → re-match unlocked, Care Navigation alerted, old clinician never shown", async () => {
    const api = buildTestApp();
    const { booking, top, match } = await matchAndBook(api);
    await api.post(`/bookings/${booking.json.id}/complete`);
    await api.post("/feedback", { booking_id: booking.json.id, ...unsure });

    const second = await api.post(`/bookings/${booking.json.id}/next-session`);
    expect(second.json.clinician_id).toBe(top.clinician_id);
    await api.post(`/bookings/${second.json.id}/complete`);
    const res = await api.post("/feedback", { booking_id: second.json.id, ...unhappy });
    expect(res.json).toMatchObject({
      decision: "rematch_unlocked",
      can_rematch: true,
      sessions_with_clinician: 2,
    });
    expect(res.json.escalation_id).toMatch(/^esc_/);

    const rematch = await api.post("/rematch", { booking_id: second.json.id });
    expect(rematch.status).toBe(200);
    expect(rematch.json).toMatchObject({ source: "rematch", patient_ref: match.patient_ref });
    expect(rematch.json.results.map((r: { clinician_id: string }) => r.clinician_id)).not.toContain(
      top.clinician_id,
    );

    const inbox = (await api.ops("GET", "/escalations")).json.escalations;
    expect(inbox[0]).toMatchObject({ type: "rematch_requested", priority: "normal" });
  });

  it("feeling unsafe → urgent re-match and an urgent alert, right after one session", async () => {
    const api = buildTestApp();
    const { booking } = await matchAndBook(api);
    await api.post(`/bookings/${booking.json.id}/complete`);
    const res = await api.post("/feedback", {
      booking_id: booking.json.id,
      rating: 1,
      continue_with_clinician: "no",
      reasons: ["felt_unsafe"],
      comment: "private words that must stay out of the alert",
    });
    expect(res.json).toMatchObject({ decision: "urgent_rematch", can_rematch: true });
    expect(res.json.message).toContain("988");
    const [alert] = (await api.ops("GET", "/escalations")).json.escalations;
    expect(alert).toMatchObject({ type: "safety_concern", priority: "urgent" });
    expect(alert.summary).not.toContain("private words");
  });

  it("booking a new clinician frees the previous clinician's caseload spot", async () => {
    const api = buildTestApp();
    const { booking, top } = await matchAndBook(api);
    await api.post(`/bookings/${booking.json.id}/complete`);
    await api.post("/feedback", {
      booking_id: booking.json.id,
      rating: 1,
      continue_with_clinician: "no",
      reasons: ["felt_unsafe"],
    });
    const before = (await api.get(`/clinicians/${top.clinician_id}`)).json.active_patients;

    const rematch = (await api.post("/rematch", { booking_id: booking.json.id })).json;
    const next = rematch.results[0];
    const slot = (await api.get(`/clinicians/${next.clinician_id}`)).json.open_slots[0];
    await api.post("/bookings", {
      match_id: rematch.match_id,
      clinician_id: next.clinician_id,
      slot_id: slot.id,
    });

    expect((await api.get(`/clinicians/${top.clinician_id}`)).json.active_patients).toBe(
      before - 1,
    );
    expect((await api.get(`/bookings/${booking.json.id}`)).json.booking.status).toBe("switched");
  });

  it("a returning patient's current clinician is kept first (continuity of care)", async () => {
    const api = buildTestApp();
    const { match, top } = await matchAndBook(api);
    const again = await api.post(`/match?patient_ref=${match.patient_ref}`, {
      ...intake,
      preferred_time_slots: ["morning"],
    });
    expect(again.json.results[0]).toMatchObject({
      clinician_id: top.clinician_id,
      group: { key: "current" },
    });
  });
});
