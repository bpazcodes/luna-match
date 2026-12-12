"use server";
/**
 * Server actions: the browser calls these, they call the API. Inputs are validated with
 * the same zod schemas the API uses, so a bad request never leaves the web server.
 */
import { PatientIntakeSchema, SessionFeedbackSchema } from "@luna/shared";
import { redirect } from "next/navigation";
import { ApiError, careApi, matchApi } from "@/lib/api";

export type ActionError = { error: string };

const message = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "We couldn't reach the matching service. Please try again.";

export async function findMatches(input: unknown): Promise<ActionError> {
  const parsed = PatientIntakeSchema.safeParse(input);
  if (!parsed.success) return { error: "A few answers are missing. Please check the steps again." };
  let matchId: string;
  try {
    matchId = (await matchApi.create(parsed.data)).match_id;
  } catch (error) {
    return { error: message(error) };
  }
  redirect(`/matches/${matchId}`);
}

export async function explainMatch(matchId: string, clinicianId: string) {
  try {
    const result = await matchApi.explain(matchId, clinicianId);
    return { text: result.explanation, source: result.source };
  } catch (error) {
    return { error: message(error) };
  }
}

export async function loadClinician(clinicianId: string) {
  try {
    const c = await matchApi.clinician(clinicianId);
    return {
      bio: c.bio,
      years_experience: c.years_experience,
      slots: c.open_slots.slice(0, 60).map((s) => ({ id: s.id, start: s.start })),
    };
  } catch (error) {
    return { error: message(error) };
  }
}

export async function bookSlot(input: {
  matchId: string;
  clinicianId: string;
  slotId: string;
}): Promise<ActionError> {
  let bookingId: string;
  try {
    const booking = await careApi.book({
      match_id: input.matchId,
      clinician_id: input.clinicianId,
      slot_id: input.slotId,
    });
    bookingId = booking.id;
  } catch (error) {
    return { error: message(error) };
  }
  redirect(`/care/${bookingId}`);
}

export async function completeSession(bookingId: string): Promise<ActionError | undefined> {
  try {
    await careApi.complete(bookingId);
  } catch (error) {
    return { error: message(error) };
  }
}

export async function sendFeedback(input: unknown) {
  const parsed = SessionFeedbackSchema.safeParse(input);
  if (!parsed.success) return { error: "Please answer both questions." };
  try {
    return { outcome: await careApi.feedback(parsed.data) };
  } catch (error) {
    return { error: message(error) };
  }
}

export async function bookNextSession(bookingId: string): Promise<ActionError> {
  let nextId: string;
  try {
    nextId = (await careApi.nextSession(bookingId)).id;
  } catch (error) {
    return { error: message(error) };
  }
  redirect(`/care/${nextId}`);
}

export async function requestRematch(bookingId: string): Promise<ActionError> {
  let matchId: string;
  try {
    matchId = (await careApi.rematch(bookingId)).match_id;
  } catch (error) {
    return { error: message(error) };
  }
  redirect(`/matches/${matchId}`);
}
