# 4. API

The API is self-documenting: open **`/docs`** on the API for Swagger UI (try any endpoint in the browser), or fetch **`/openapi.json`** for the OpenAPI 3.1 spec. Both are generated from the same zod schemas that validate requests. This page is the short tour.

## Main endpoints

| Method and path                                  | What it does                                                                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /match`                                    | Validates the intake, runs the engine, stores the audit record, returns ranked clinicians.                                                                                      |
| `GET /clinicians`                                | The mock clinician data. Filters: `state`, `appointment_type`, `language`, `insurance`, `specialty`, `accepting_new_patients`. Paginated with `page` and `page_size` (max 100). |
| `GET /match/explain?match_id=…[&clinician_id=…]` | Natural-language explanation of the top match, or of any clinician in the results. Cached.                                                                                      |
| `/mock-scheduling/v1/*`                          | The mock external scheduling API (below).                                                                                                                                       |

### `POST /match`

```bash
curl -X POST "$API_URL/match" -H "content-type: application/json" -d '{
  "state": "TX",
  "language": "spanish",
  "insurance_provider": "bcbs",
  "appointment_type": "therapy",
  "clinical_needs": ["postpartum", "anxiety"],
  "preferred_time_slots": ["evening"],
  "urgency_level": "flexible"
}'
```

Response (trimmed to one result):

```json
{
  "match_id": "mt_wsnhc0z3d7",
  "created_at": "2026-12-12T01:59:36.771Z",
  "patient_ref": "pt_09yfvmtxw7",
  "source": "intake",
  "intake": {
    "state": "TX",
    "language": "spanish",
    "gender_preference": "no_preference",
    "...": "..."
  },
  "results": [
    {
      "rank": 1,
      "clinician_id": "clin_026",
      "full_name": "Hannah Salazar",
      "pronouns": "she/her",
      "credentials": "LPC",
      "score": 100,
      "match_type": "full",
      "available": true,
      "next_available_at": "2026-12-12T02:30:00.000Z",
      "explanation": "Licensed in Texas · In-network with Blue Cross Blue Shield · Available within the hour · Speaks Spanish · Focuses on postpartum & anxiety · Has evenings open",
      "overlapping_attributes": [
        { "attribute": "state", "value": "TX", "label": "Licensed in Texas" },
        { "attribute": "insurance", "value": "bcbs", "label": "Accepts Blue Cross Blue Shield" },
        { "attribute": "language", "value": "spanish", "label": "Speaks Spanish" },
        { "attribute": "specialty", "value": "postpartum", "label": "Postpartum" },
        { "attribute": "time_slot", "value": "evening", "label": "Evenings open" },
        {
          "attribute": "availability",
          "value": "AVAILABLE_WITHIN_1H",
          "label": "Available within the hour"
        }
      ],
      "differences": [],
      "in_network": true,
      "group": { "key": "full", "label": "Best matches for you" }
    }
  ],
  "relaxations": [],
  "show_crisis_resources": false,
  "supply_gap": false
}
```

Live availability changes every few seconds, so two identical requests can rank differently. That's the real-time integration working, and each match's audit record shows exactly what it saw.

Errors use one shape, `{ "error": "...", "message": "..." }`. An invalid intake returns **400** with `error: "invalid_request"` and an `issues` list naming each field that failed, for example an insurer not offered in the patient's state.

### `GET /match/explain`

```json
{
  "match_id": "mt_wsnhc0z3d7",
  "clinician_id": "clin_026",
  "explanation": "Hannah is in-network with your Blue Cross Blue Shield plan and has an opening within the hour…",
  "source": "llm",
  "model": "gpt-6.2-sol",
  "cached": false
}
```

`source` is `template` when no OpenAI key is set, or the model call fails, times out, is declined or comes back incomplete.

## Care flow

| Method and path                    | What it does                                                                  |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| `GET /matches/{id}`                | A stored match, for the results page.                                         |
| `GET /clinicians/{id}`             | One clinician's profile and open slots.                                       |
| `POST /bookings`                   | Books a slot from a match through the scheduling vendor.                      |
| `GET /bookings/{id}`               | A booking with its feedback and the latest switching decision.                |
| `POST /bookings/{id}/complete`     | Demo control: marks the session as held, so feedback is due.                  |
| `POST /bookings/{id}/next-session` | Books the next session with the same clinician.                               |
| `POST /feedback`                   | Post-session feedback. Returns the switching decision and raises escalations. |
| `POST /rematch`                    | New matches once a switch is unlocked, excluding the current clinician.       |

## Ops API (`/ops/*`)

Every route needs the header `x-ops-passcode`. This is demo-grade access: a real deployment would use single sign-on with roles. The web console keeps the passcode in an httpOnly cookie and adds the header on the server, so it never reaches browser JavaScript.

| Method and path                                                             | What it does                                                                                       |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `GET /ops/overview`                                                         | KPIs for the last 7 days. See [Metrics](08-metrics.md).                                            |
| `GET /ops/config` · `POST /ops/config`                                      | Configuration history; save a new version (optionally active).                                     |
| `POST /ops/config/{version}/activate`                                       | Activate or roll back to a version.                                                                |
| `POST /ops/preview`                                                         | What-if: rank sample intakes with a draft configuration next to the active one. Nothing is stored. |
| `GET /ops/overrides` · `POST /ops/overrides` · `DELETE /ops/overrides/{id}` | List, create and revoke overrides.                                                                 |
| `GET /ops/audit` · `GET /ops/audit/{id}`                                    | The audit log (filter by source and state, cursor pagination) and one full record.                 |
| `POST /ops/audit/{id}/replay`                                               | Re-run a match on its stored inputs and compare.                                                   |
| `GET /ops/load`                                                             | Caseload and utilization per clinician.                                                            |
| `GET /ops/feed` · `POST /ops/feed` · `GET /ops/feed/stream`                 | Live feed status and recent events; pause, resume or step it; server-sent event stream.            |
| `GET /ops/escalations` · `POST /ops/escalations/{id}/resolve`               | Care Navigation inbox.                                                                             |
| `POST /ops/reset`                                                           | Reset the demo data to the seed.                                                                   |

## Mock scheduling vendor (`/mock-scheduling/v1/*`)

Stands in for an external calendar provider. It has its own API key (`x-api-key`) and its own tables; the API calls it over HTTP.

| Method and path                                             | What it does                                      |
| ----------------------------------------------------------- | ------------------------------------------------- |
| `GET /mock-scheduling/v1/slots?clinician_ids=…&from=…&to=…` | Open slots for some clinicians in a time range.   |
| `POST /mock-scheduling/v1/appointments`                     | Books a slot. Fails if someone else just took it. |
| `DELETE /mock-scheduling/v1/appointments/{id}`              | Cancels and reopens the slot.                     |

Slots are generated from each clinician's weekly schedule for the next 14 days and topped up as time passes. The feed simulator changes them on its own.

## Health

`GET /health` → `{ "status": "ok", "engineVersion": "1.0.0" }`
