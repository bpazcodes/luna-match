/**
 * HTTP API of the mock scheduling service, mounted at /mock-scheduling.
 * Protected by its own API key (header `x-api-key`), like a real vendor would be.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { SLOT_STATUSES, SlotSchema } from "@luna/shared";
import type { Deps } from "../deps";
import { ErrorSchema, validationHook } from "../lib/http";
import { bookSlot, cancelAppointment, listSlots } from "./service";

const tags = ["Mock scheduling (external)"];
const security = [{ SchedulingApiKey: [] }];

const AppointmentSchema = z
  .object({
    id: z.string(),
    slot_id: z.string(),
    clinician_id: z.string(),
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    status: z.enum(["booked", "cancelled"]),
  })
  .openapi("SchedulingAppointment");

const listSlotsRoute = createRoute({
  method: "get",
  path: "/v1/slots",
  tags,
  security,
  summary: "List slots for clinicians in a time range",
  request: {
    query: z.object({
      clinician_ids: z.string().optional().openapi({ description: "Comma-separated ids" }),
      from: z.iso.datetime(),
      to: z.iso.datetime(),
      status: z.enum(SLOT_STATUSES).optional(),
    }),
  },
  responses: {
    200: {
      description: "Slots, earliest first",
      content: { "application/json": { schema: z.object({ slots: z.array(SlotSchema) }) } },
    },
  },
});

const bookRoute = createRoute({
  method: "post",
  path: "/v1/appointments",
  tags,
  security,
  summary: "Book an open slot",
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z.object({
            slot_id: z.string(),
            external_ref: z.string().openapi({ description: "The caller's booking id" }),
          }),
        },
      },
    },
  },
  responses: {
    201: { description: "Booked", content: { "application/json": { schema: AppointmentSchema } } },
    404: { description: "No such slot", content: { "application/json": { schema: ErrorSchema } } },
    409: {
      description: "Slot already taken",
      content: { "application/json": { schema: ErrorSchema } },
    },
  },
});

const cancelRoute = createRoute({
  method: "delete",
  path: "/v1/appointments/{id}",
  tags,
  security,
  summary: "Cancel an appointment (reopens the slot)",
  request: { params: z.object({ id: z.string() }) },
  responses: {
    204: { description: "Cancelled" },
    404: { description: "Not found", content: { "application/json": { schema: ErrorSchema } } },
  },
});

export function schedulingRoutes(deps: Deps) {
  const app = new OpenAPIHono({ defaultHook: validationHook });

  app.use("*", async (c, next) => {
    if (c.req.header("x-api-key") !== deps.schedulingApiKey) {
      return c.json({ error: "unauthorized", message: "Missing or wrong x-api-key" }, 401);
    }
    await next();
  });

  app.openapi(listSlotsRoute, (c) => {
    const q = c.req.valid("query");
    const slots = listSlots(deps.db, {
      clinicianIds: q.clinician_ids?.split(",").filter(Boolean),
      from: q.from,
      to: q.to,
      status: q.status,
    });
    return c.json({ slots }, 200);
  });

  app.openapi(bookRoute, (c) => {
    const { slot_id, external_ref } = c.req.valid("json");
    const result = bookSlot(deps.db, slot_id, external_ref, deps.clock());
    if (result.ok) return c.json(result.appointment, 201);
    return result.reason === "slot_not_found"
      ? c.json({ error: "slot_not_found", message: "No such slot" }, 404)
      : c.json({ error: "slot_taken", message: "That time was just taken" }, 409);
  });

  app.openapi(cancelRoute, (c) => {
    const ok = cancelAppointment(deps.db, c.req.valid("param").id);
    return ok
      ? c.body(null, 204)
      : c.json({ error: "not_found", message: "No such appointment" }, 404);
  });

  return app;
}
