/**
 * Patient-facing API: match, clinicians, explanations, booking, feedback, re-match.
 * Every route is typed by zod schemas, which also generate the OpenAPI docs at /docs.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  APPOINTMENT_TYPE_IDS,
  BookingSchema,
  ClinicianSchema,
  INSURER_IDS,
  LANGUAGE_IDS,
  MatchResponseSchema,
  PatientIntakeSchema,
  SELF_PAY,
  SessionFeedbackSchema,
  SlotSchema,
  SPECIALTY_IDS,
  STATE_CODES,
  SWITCH_DECISIONS,
} from "@luna/shared";
import type { Deps } from "../deps";
import { ErrorSchema, notFound, validationHook } from "../lib/http";
import {
  bookNextSession,
  completeSession,
  createBooking,
  currentClinicianFor,
  getBooking,
  rematch,
  submitFeedback,
  switchState,
} from "../services/care";
import { explainMatch } from "../services/explain";
import { createMatch, getRun, toResponse } from "../services/matching";
import { clinicianSource } from "../sources";

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { "application/json": { schema } },
});
const body = <T extends z.ZodType>(schema: T) => ({
  required: true,
  content: { "application/json": { schema } },
});
const error = (description: string) => json(ErrorSchema, description);

const MatchResponse = MatchResponseSchema.meta({ id: "MatchResponse" });
const Clinician = ClinicianSchema.meta({ id: "Clinician" });
const Booking = BookingSchema.meta({ id: "Booking" });

// ── Matching ────────────────────────────────────────────────────────────────

const matchRoute = createRoute({
  method: "post",
  path: "/match",
  tags: ["Matching"],
  summary: "Match a patient with clinicians",
  description:
    "Ranks clinicians for the patient's preferences. Only clinicians licensed in the patient's state who offer the appointment type are returned. Other preferences are soft: if fewer than 3 clinicians meet all of them, the least important are relaxed one at a time and the response says which. Every match is recorded in the audit log.",
  request: {
    body: body(PatientIntakeSchema),
    query: z.object({
      patient_ref: z.string().optional().openapi({
        description: "Returning patient: keeps their current clinician first (continuity of care).",
      }),
    }),
  },
  responses: {
    200: json(MatchResponse, "Ranked clinicians, best first, grouped by match type"),
    400: error("Invalid intake"),
  },
});

const getMatchRoute = createRoute({
  method: "get",
  path: "/matches/{id}",
  tags: ["Matching"],
  summary: "Fetch a past match result",
  request: { params: z.object({ id: z.string() }) },
  responses: { 200: json(MatchResponse, "The match"), 404: error("Not found") },
});

const explainRoute = createRoute({
  method: "get",
  path: "/match/explain",
  tags: ["Matching"],
  summary: "Explain a match in plain language",
  description:
    "Explains why a clinician (the top match by default) was matched, in warm, plain words. Written by an OpenAI model from the engine's breakdown, with a template fallback so it always answers. Cached per match and clinician.",
  request: {
    query: z.object({
      match_id: z.string(),
      clinician_id: z.string().optional().openapi({ description: "Defaults to the top match" }),
    }),
  },
  responses: {
    200: json(
      z
        .object({
          match_id: z.string(),
          clinician_id: z.string(),
          explanation: z.string(),
          source: z.enum(["llm", "template"]),
          model: z.string().nullable(),
          cached: z.boolean(),
        })
        .openapi("MatchExplanation"),
      "The explanation",
    ),
    404: error("Match or clinician not found"),
  },
});

// ── Clinicians ──────────────────────────────────────────────────────────────

const listCliniciansRoute = createRoute({
  method: "get",
  path: "/clinicians",
  tags: ["Clinicians"],
  summary: "List clinicians (mock data)",
  request: {
    query: z.object({
      state: z.enum(STATE_CODES).optional(),
      appointment_type: z.enum(APPOINTMENT_TYPE_IDS).optional(),
      language: z.enum(LANGUAGE_IDS).optional(),
      insurance: z.enum([...INSURER_IDS, SELF_PAY]).optional(),
      specialty: z.enum(SPECIALTY_IDS).optional(),
      accepting_new_patients: z.enum(["true", "false"]).optional(),
      page: z.coerce.number().int().min(1).default(1),
      page_size: z.coerce.number().int().min(1).max(100).default(25),
    }),
  },
  responses: {
    200: json(
      z.object({
        data: z.array(Clinician),
        page: z.number(),
        page_size: z.number(),
        total: z.number(),
      }),
      "Clinicians, by id",
    ),
  },
});

const getClinicianRoute = createRoute({
  method: "get",
  path: "/clinicians/{id}",
  tags: ["Clinicians"],
  summary: "A clinician with their open slots for the next two weeks",
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: json(Clinician.extend({ open_slots: z.array(SlotSchema) }), "The clinician"),
    404: error("Not found"),
  },
});

// ── Care: booking, feedback, re-match ───────────────────────────────────────

const SwitchStateSchema = z.object({
  sessions_with_feedback: z.number(),
  latest_decision: z.enum(SWITCH_DECISIONS).nullable(),
  can_rematch: z.boolean(),
  feedback_due: z.boolean(),
});

const bookRoute = createRoute({
  method: "post",
  path: "/bookings",
  tags: ["Care"],
  summary: "Book a slot with a matched clinician",
  description: "Books through the (mock) external scheduling service.",
  request: {
    body: body(z.object({ match_id: z.string(), clinician_id: z.string(), slot_id: z.string() })),
  },
  responses: {
    201: json(Booking, "Booked"),
    404: error("Match or slot not found"),
    409: error("The slot was just taken"),
    422: error("Clinician is not part of this match"),
  },
});

const getBookingRoute = createRoute({
  method: "get",
  path: "/bookings/{id}",
  tags: ["Care"],
  summary: "A booking, its clinician and where the switching flow stands",
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: json(
      z.object({ booking: Booking, clinician: Clinician, switch_state: SwitchStateSchema }),
      "The booking",
    ),
    404: error("Not found"),
  },
});

const completeRoute = createRoute({
  method: "post",
  path: "/bookings/{id}/complete",
  tags: ["Care"],
  summary: "Demo control: mark the session as completed",
  description: "In production the EHR reports completed sessions. This lets the demo move forward.",
  request: { params: z.object({ id: z.string() }) },
  responses: { 200: json(Booking, "Updated"), 404: error("Not found") },
});

const nextSessionRoute = createRoute({
  method: "post",
  path: "/bookings/{id}/next-session",
  tags: ["Care"],
  summary: "Book the same clinician's next opening",
  request: { params: z.object({ id: z.string() }) },
  responses: {
    201: json(Booking, "Booked"),
    404: error("Not found"),
    409: error("No openings"),
  },
});

const feedbackRoute = createRoute({
  method: "post",
  path: "/feedback",
  tags: ["Care"],
  summary: "Post-session feedback (required before a switch)",
  description:
    "Feeds the switching rules: happy → continue; unclear or a first bad session → encourage a second session; two dissatisfied sessions → re-match unlocked and Care Navigation alerted; felt unsafe → urgent re-match.",
  request: { body: body(SessionFeedbackSchema) },
  responses: {
    200: json(
      z.object({
        decision: z.enum(SWITCH_DECISIONS),
        can_rematch: z.boolean(),
        sessions_with_clinician: z.number(),
        message: z.string(),
        escalation_id: z.string().nullable(),
      }),
      "What happens next",
    ),
    404: error("Booking not found"),
    409: error("Session not completed yet, or feedback already given"),
  },
});

const rematchRoute = createRoute({
  method: "post",
  path: "/rematch",
  tags: ["Care"],
  summary: "New matches after the switching rules allow it",
  description: "Reuses the original preferences and never shows the patient's previous clinicians.",
  request: { body: body(z.object({ booking_id: z.string() })) },
  responses: {
    200: json(MatchResponse, "New matches"),
    404: error("Booking not found"),
    409: error("Re-match is not unlocked yet"),
  },
});

// ── Handlers ────────────────────────────────────────────────────────────────

export function publicRoutes(deps: Deps) {
  const app = new OpenAPIHono({ defaultHook: validationHook });

  app.openapi(matchRoute, async (c) => {
    const intake = c.req.valid("json");
    const { patient_ref } = c.req.valid("query");
    const pinned = patient_ref ? currentClinicianFor(deps, patient_ref) : undefined;
    const run = await createMatch(deps, intake, {
      source: "intake",
      patient_ref,
      context: pinned ? { pinned_clinician_id: pinned } : {},
    });
    return c.json(toResponse(run), 200);
  });

  app.openapi(getMatchRoute, (c) => {
    const run = getRun(deps, c.req.valid("param").id);
    return run ? c.json(toResponse(run), 200) : c.json(notFound("Match"), 404);
  });

  app.openapi(explainRoute, async (c) => {
    const { match_id, clinician_id } = c.req.valid("query");
    const run = getRun(deps, match_id);
    if (!run) return c.json(notFound("Match"), 404);
    const outcome = await explainMatch(deps, run, clinician_id);
    if (!outcome.ok) {
      return c.json(
        notFound(outcome.reason === "no_results" ? "A top match" : "That clinician in this match"),
        404,
      );
    }
    return c.json(
      {
        match_id,
        clinician_id: outcome.clinician_id,
        explanation: outcome.explanation.text,
        source: outcome.explanation.source,
        model: outcome.explanation.model,
        cached: outcome.cached,
      },
      200,
    );
  });

  app.openapi(listCliniciansRoute, (c) => {
    const q = c.req.valid("query");
    const all = clinicianSource
      .all(deps.db)
      .filter(
        (cl) =>
          (!q.state || cl.licensed_states.includes(q.state)) &&
          (!q.appointment_type || cl.appointment_types.includes(q.appointment_type)) &&
          (!q.language || cl.languages.includes(q.language)) &&
          (!q.insurance || q.insurance === SELF_PAY || cl.insurances.includes(q.insurance)) &&
          (!q.specialty || cl.specialties.includes(q.specialty)) &&
          (!q.accepting_new_patients ||
            String(cl.accepting_new_patients) === q.accepting_new_patients),
      );
    const start = (q.page - 1) * q.page_size;
    return c.json(
      {
        data: all.slice(start, start + q.page_size),
        page: q.page,
        page_size: q.page_size,
        total: all.length,
      },
      200,
    );
  });

  app.openapi(getClinicianRoute, async (c) => {
    const clinician = clinicianSource.byId(deps.db, c.req.valid("param").id);
    if (!clinician) return c.json(notFound("Clinician"), 404);
    const now = deps.clock();
    const to = new Date(Date.parse(now) + 14 * 86_400_000).toISOString();
    const open_slots = await deps.scheduling.openSlots([clinician.id], now, to);
    return c.json({ ...clinician, open_slots }, 200);
  });

  app.openapi(bookRoute, async (c) => {
    const result = await createBooking(deps, c.req.valid("json"));
    if (result.ok) return c.json(result.booking, 201);
    switch (result.reason) {
      case "match_not_found":
        return c.json(notFound("Match"), 404);
      case "slot_not_found":
        return c.json(notFound("Slot"), 404);
      case "slot_taken":
        return c.json(
          { error: "slot_taken", message: "That time was just taken. Please pick another." },
          409,
        );
      case "not_in_results":
        return c.json(
          { error: "not_in_results", message: "That clinician isn't part of this match." },
          422,
        );
    }
  });

  app.openapi(getBookingRoute, (c) => {
    const booking = getBooking(deps, c.req.valid("param").id);
    const clinician = booking && clinicianSource.byId(deps.db, booking.clinician_id);
    if (!booking || !clinician) return c.json(notFound("Booking"), 404);
    return c.json({ booking, clinician, switch_state: switchState(deps, booking) }, 200);
  });

  app.openapi(completeRoute, (c) => {
    const result = completeSession(deps, c.req.valid("param").id);
    return result.ok ? c.json(result.booking, 200) : c.json(notFound("Booking"), 404);
  });

  app.openapi(nextSessionRoute, async (c) => {
    const result = await bookNextSession(deps, c.req.valid("param").id);
    if (result.ok) return c.json(result.booking, 201);
    if (result.reason === "booking_not_found") return c.json(notFound("Booking"), 404);
    return c.json({ error: "no_openings", message: "No openings in the next two weeks." }, 409);
  });

  app.openapi(feedbackRoute, async (c) => {
    const result = await submitFeedback(deps, c.req.valid("json"));
    if (result.ok) {
      const { ok: _, ...payload } = result;
      return c.json(payload, 200);
    }
    if (result.reason === "booking_not_found") return c.json(notFound("Booking"), 404);
    return c.json(
      {
        error: result.reason,
        message:
          result.reason === "feedback_exists"
            ? "Feedback for this session was already received."
            : "Feedback opens once the session has taken place.",
      },
      409,
    );
  });

  app.openapi(rematchRoute, async (c) => {
    const result = await rematch(deps, c.req.valid("json").booking_id);
    if (result.ok) return c.json(toResponse(result.run), 200);
    if (result.reason === "booking_not_found") return c.json(notFound("Booking"), 404);
    return c.json(
      {
        error: "rematch_locked",
        message: "Re-matching opens after feedback shows the fit isn't working.",
      },
      409,
    );
  });

  return app;
}
