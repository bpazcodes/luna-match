# 3. Data model

The data schemas for patients, clinicians, results and the audit trail. Every schema below is a zod schema in `packages/shared/src/schemas`. The same schema validates API input, types the web app, and generates the OpenAPI spec.

All clinicians are fictional. `data/clinicians.json` holds 83 of them, made by `scripts/generate-clinicians.ts` and checked against the schema in tests.

## Patient intake

Eight fields. No name, birth date or contact details: none are needed to match, so none are stored.

| Field                  | Type                 | Values                                                                                                                                                                                                                              | Default       | Notes                                                         |
| ---------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------- |
| `state`                | enum                 | AK, CA, DC, FL, GA, IL, MD, NC, NJ, NY, PA, TX, VA                                                                                                                                                                                  | — (required)  | Hard filter. Also sets the patient's time zone.               |
| `language`             | enum                 | english, spanish, portuguese, haitian_creole, mandarin                                                                                                                                                                              | english       | Strong preference, relaxed last.                              |
| `gender_preference`    | enum                 | female, male, nonbinary, no_preference                                                                                                                                                                                              | no_preference | Optional preference.                                          |
| `insurance_provider`   | enum                 | One of 20 insurers (national and regional plans, Medicare, Medicaid, Tricare), or `self_pay`                                                                                                                                        | — (required)  | Rejected if the insurer isn't offered in the patient's state. |
| `appointment_type`     | enum                 | therapy, medication                                                                                                                                                                                                                 | — (required)  | Hard filter (therapist or prescriber).                        |
| `clinical_needs`       | array of enum, max 5 | 15 focus areas: anxiety, depression, postpartum, pregnancy, infertility & IVF, pregnancy loss, birth trauma, trauma & PTSD, OCD, perimenopause & menopause, grief & loss, life transitions, parenting stress, couples therapy, ADHD | []            | **Emptied for medication**, by the UI and again by the API.   |
| `preferred_time_slots` | array of enum        | morning (8–12), afternoon (12–17), evening (17–21) on weekdays; weekend (8–21)                                                                                                                                                      | []            | In the patient's local time.                                  |
| `urgency_level`        | enum                 | immediate, flexible                                                                                                                                                                                                                 | flexible      | Picks the weight profile and turns on the safety notice.      |

Example:

```json
{
  "state": "TX",
  "language": "spanish",
  "insurance_provider": "bcbs",
  "appointment_type": "therapy",
  "clinical_needs": ["postpartum", "anxiety"],
  "preferred_time_slots": ["evening"],
  "urgency_level": "flexible"
}
```

## Clinician

| Field                                                             | Type                                                                         | Used for                                                 |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------- |
| `id`                                                              | `clin_###`                                                                   | —                                                        |
| `full_name`, `pronouns`, `credentials`, `bio`, `years_experience` | profile                                                                      | Display and explanations                                 |
| `gender`                                                          | female, male, nonbinary                                                      | Gender preference                                        |
| `role`                                                            | therapist, prescriber                                                        | Eligibility (appointment type)                           |
| `appointment_types`                                               | therapy, medication                                                          | Eligibility                                              |
| `licensed_states`                                                 | array of state codes                                                         | Eligibility (hard filter)                                |
| `languages`                                                       | array                                                                        | Language preference                                      |
| `specialties`                                                     | array of focus areas                                                         | Specialty score                                          |
| `approach_tags`                                                   | perinatal_certified, trauma_informed, lgbtq_affirming, culturally_responsive | Clinical depth (flagged feature)                         |
| `insurances`                                                      | array of insurers                                                            | Insurance score                                          |
| `timezone`                                                        | IANA zone                                                                    | Turning the weekly schedule into real slots              |
| `schedule`                                                        | weekly blocks `{ day, start, end }`                                          | The mock scheduling vendor builds bookable slots from it |
| `max_active_patients`, `active_patients`                          | integers                                                                     | Eligibility (capacity) and load balancing                |
| `matches_last_7d`                                                 | integer                                                                      | Load balancing ("match count")                           |
| `accepting_new_patients`                                          | boolean                                                                      | Eligibility                                              |

The roster is shaped like a real perinatal practice: 65 therapists and 18 prescribers; 70 women, 7 nonbinary clinicians and 6 men; everyone speaks English, 26 also speak Spanish, and a few speak Portuguese, Haitian Creole or Mandarin. Coverage is deliberately uneven: Texas has 16 clinicians, Florida 15, Virginia 4, and Alaska only 1 therapist and no prescriber, so the relaxation ladder and the supply-gap path both show up in demos. `pnpm report:coverage` prints the coverage table.

## Match result (patient-facing)

`POST /match` returns these for each clinician.

| Field                                             | Meaning                                                                                      |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `full_name`                                       | —                                                                                            |
| `score`                                           | 0–100 patient fit (no load or boost in it)                                                   |
| `explanation`                                     | "Licensed in Texas · In-network with Blue Cross Blue Shield · Available within the hour · …" |
| `available`                                       | An open slot within 72 hours                                                                 |
| `overlapping_attributes`                          | `{ attribute, value, label }` for each thing that matches                                    |
| `rank`, `clinician_id`, `pronouns`, `credentials` | Display                                                                                      |
| `match_type`                                      | `full` (meets every stated preference) or `close`                                            |
| `next_available_at`                               | ISO time of the earliest opening                                                             |
| `differences`                                     | For close matches, what differs, in plain words                                              |
| `in_network`                                      | Insurance match                                                                              |
| `group`                                           | `{ key, label }`: the results-page section, e.g. "Speak Portuguese · out-of-network"         |

The response also carries `match_id`, `patient_ref` (a random reference, not identity), the validated `intake`, the `relaxations` applied with their patient-facing messages, `show_crisis_resources` and `supply_gap`.

Nothing from the backend-only prioritization (weights, load, overrides) is in the patient response.

## Audit record (`match_runs`)

One row per match, append-only, with summary columns for the console's filters and the full record as JSON.

| Part             | Contents                                                                                                                                                                                                    | Why                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Who and when     | `id`, `created_at`, `source` (intake or rematch), `patient_ref`                                                                                                                                             | Traceability without identity                            |
| Input            | The validated intake                                                                                                                                                                                        | What the patient asked for                               |
| Configuration    | `config_version`                                                                                                                                                                                            | Which weights and rules were used                        |
| Live data seen   | `availability_snapshot`, `load_snapshot` (caseload, match count, accepting), `overrides_active`                                                                                                             | Replay with exactly the same inputs                      |
| Context          | Excluded clinicians, pinned clinician (re-match)                                                                                                                                                            | Continuity rules                                         |
| Every evaluation | For each clinician licensed in the state: eligible or not, exclusion reason, each feature's score, weight and whether it applied, fit, load nudge, boost, rank score, unmet preferences, reason codes, rank | Explain any decision, including why someone wasn't shown |
| Outcome          | Results, relaxations, overrides applied, crisis flag, supply gap                                                                                                                                            | What the patient saw                                     |
| Performance      | `latency_ms`                                                                                                                                                                                                | Ops KPI                                                  |

**Replay** (`POST /ops/audit/{id}/replay`, or the button in the console) runs the engine again on the stored inputs and the stored config version, and reports whether the results and every evaluation are identical.

## Engine configuration (`engine_configs`)

Versioned as one unit; exactly one version is active. Each new version records a note and its author.

```jsonc
{
  "version": 1,
  "weights": {
    "flexible": {
      "specialty": 0.28,
      "insurance": 0.22,
      "availability": 0.2,
      "language": 0.12,
      "time_slots": 0.1,
      "gender": 0.08,
      "clinical_depth": 0.1
    },
    "immediate": {
      "availability": 0.38,
      "insurance": 0.2,
      "specialty": 0.16,
      "language": 0.12,
      "time_slots": 0.06,
      "gender": 0.08,
      "clinical_depth": 0.05
    }
  },
  "flags": { "clinical_depth": false },
  "load_balancing": { "max_nudge_points": 2.5, "weekly_match_target": 6 },
  "relaxation": {
    "min_full_matches": 3,
    "order": ["time_slots", "gender", "specialty", "insurance", "language"]
  },
  "max_results": 6,
  "note": "Initial configuration",
  "created_by": "system"
}
```

## Overrides (`overrides`)

```jsonc
{
  "id": "ovr_…",
  "type": "boost", // exclude | pause_new_matches | boost
  "clinician_id": "clin_041",
  "boost_points": 3, // boost only, 0–5
  "scope": { "states": ["TX"] }, // optional: states and/or insurers
  "reason": "Ramping up Texas caseload",
  "created_by": "Care team member",
  "created_at": "2026-12-11T15:00:00Z",
  "expires_at": "2026-12-25T15:00:00Z" // or null
}
```

Revoking sets `revoked_at` and `revoked_by`; nothing is deleted.

## Care flow tables

| Table              | Holds                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `bookings`         | Booked sessions: match, patient reference, clinician, slot, status                                                        |
| `session_feedback` | Rating 1–5, would continue (yes, unsure, no), reasons, optional comment, the switching decision                           |
| `escalations`      | Care Navigation items: type (rematch_requested, safety_concern, supply_gap, urgent_intake), priority, summary, resolution |
| `explanations`     | Cached "Why this match?" text, its source (llm or template) and model                                                     |

## Mock scheduling vendor tables

`scheduling_slots` and `scheduling_appointments` belong to the vendor, not the API. The API reads and books them only through the vendor's HTTP routes and API key, as it would with a real calendar provider.
