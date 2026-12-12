# 1. Solution architecture

## In one paragraph

A TypeScript monorepo with two apps and two libraries. The **web app** (Next.js) holds the patient experience and the Care team console. The **API** (Node + Hono) validates input, gathers live data through small source interfaces, runs the **matching engine**, writes an audit record for every match, and serves a mock **scheduling vendor** with its own API key. The engine is a pure library with no database, network or clock, so the same input always gives the same ranking, which is what makes every past match replayable.

## Components

```mermaid
flowchart LR
  subgraph Web["Web app · Next.js (Vercel)"]
    P["Patient app<br/>intake · results · booking · feedback"]
    O["Care team console<br/>/ops"]
  end

  subgraph API["API · Node + Hono (Railway)"]
    V["Validation<br/>shared zod schemas"]
    S["Data sources<br/>clinicians · config · overrides · availability"]
    E["Matching engine<br/>packages/engine (pure)"]
    A[("Audit log<br/>match_runs")]
    X["Explainer<br/>OpenAI + template fallback"]
    C["Care flow<br/>bookings · feedback · switching"]
    N["Escalations<br/>Care Navigation inbox"]
  end

  subgraph Vendor["Mock scheduling vendor · /mock-scheduling (own API key)"]
    SCH["Slots & appointments"]
    F["Live feed simulator<br/>bookings · cancellations · same-day openings"]
  end

  DB[("SQLite<br/>seeded from data/clinicians.json")]
  LLM["OpenAI Responses API"]
  WH["Webhook (optional)<br/>n8n · Zapier → Asana / GHL / Slack"]

  P -->|POST /match| V
  O -->|/ops/* + passcode| V
  V --> S --> E --> A
  S -->|HTTP + x-api-key| SCH
  F --> SCH
  S --> DB
  A --> DB
  X -->|preferences + breakdown only| LLM
  C --> SCH
  C --> N
  N -.-> WH
```

| Component              | Where                                                                     | What it does                                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Patient app            | `apps/web/src/app` (`/`, `/intake`, `/matches/[id]`, `/care/[bookingId]`) | Seven-step intake (six for medication), results grouped into best matches and "More options", "Why this match?", slot picker and booking, post-session feedback and re-match.                                 |
| Care team console      | `apps/web/src/app/ops`                                                    | Overview KPIs with the live availability feed, Care Navigation inbox, audit log with replay, caseload, versioned weights with a what-if preview, overrides.                                                   |
| Shared schemas         | `packages/shared`                                                         | One zod schema per concept (intake, clinician, match result, audit record, engine config, overrides). The API validates with them, the web app types its forms with them, and OpenAPI is generated from them. |
| Matching engine        | `packages/engine`                                                         | Eligibility, feature scores, fit score, load balancing, overrides, relaxation ladder, explanations, switching rules. No I/O. 78 unit tests.                                                                   |
| API                    | `apps/api`                                                                | Hono routes with OpenAPI. Gathers the engine's inputs, runs it, stores the audit record, explains, books, records feedback, raises escalations. Swagger UI at `/docs`.                                        |
| Data sources           | `apps/api/src/sources`                                                    | Small interfaces between the API and storage or vendors. Swapping SQLite for Postgres, or the mock feed for a data lake, changes this folder only.                                                            |
| Mock scheduling vendor | `apps/api/src/scheduling`                                                 | Behaves like an external calendar API: its own routes, tables and API key. The API calls it over HTTP, never by reaching into its tables.                                                                     |
| Live feed              | `apps/api/src/scheduling/feed.ts`                                         | Every few seconds another patient books a slot, someone cancels, or a clinician opens a same-day slot. The next match sees the change.                                                                        |
| Explainer              | `apps/api/src/services/explain.ts`                                        | Turns the engine's breakdown into a warm paragraph with an OpenAI model. Falls back to a template on no key, error, timeout, refusal or incomplete answer. Cached per match and clinician.                    |
| Escalations            | `apps/api/src/services/escalations.ts`                                    | Switching and safety events land in the console inbox, and are POSTed to a webhook when one is configured.                                                                                                    |

## Data flow: one match

1. **Validate.** `POST /match` parses the body with `PatientIntakeSchema`. Defaults are applied, and `clinical_needs` is emptied for medication appointments, even if a client sends some.
2. **Gather inputs.** The API loads clinicians licensed in the patient's state, the active engine configuration, the overrides in force, and a live availability snapshot from the scheduling vendor (next opening and open time windows, in the patient's time zone).
3. **Run the engine.** Hard eligibility → seven feature scores → fit score → load nudge and override boost → ranking → relaxation ladder → patient-facing results and audit detail. See [Matching logic](02-matching-logic.md).
4. **Record.** One `match_runs` row holds the intake, the availability snapshot, each clinician's live load, the overrides in force, the config version, every evaluation (eligible or not, with reasons) and the results. That is enough to replay the match later.
5. **Respond.** The results go back with the five fields the brief requires, plus group headings, differences and a crisis flag.
6. **Explain on demand.** `GET /match/explain` writes the "Why this match?" paragraph for the top match, or any clinician in the results.

## Real-time data

The brief asks the engine to "integrate with real-time data sources (e.g., data lake)". In this prototype:

- **Availability is fetched live at match time** from the scheduling vendor over HTTP, never from a cached copy.
- **The vendor's data changes on its own** through the feed simulator, so rankings visibly shift between two identical requests. The ops Overview streams these events (server-sent events through a web route that keeps the passcode server-side).
- **The engine never knows where data came from.** The API builds an `AvailabilitySnapshot` and a clinician list through `sources/`, and passes them in.

**In production**, the same interfaces would read from LunaHub's EHR / scheduling vendor (webhooks or API) and from the data lake (change-data-capture or a feature store for caseload and match counts). Only `apps/api/src/sources` and the scheduling client would change, and a production version would keep matching on profile data, with availability marked unverified, if the scheduling source were briefly unreachable. Each vendor call already gives up after 5 seconds.

## Tech stack

| Layer           | Choice                                                                                | Why                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Language        | TypeScript end to end                                                                 | One language and shared types between API, engine and UI.                                                         |
| Frontend        | Next.js 16 (App Router, React 19, React Compiler), Tailwind CSS 4                     | Server components keep secrets server-side; partial prerendering makes pages fast.                                |
| Backend         | Node 26 + Hono + `@hono/zod-openapi`                                                  | Small and readable; routes generate their own OpenAPI spec from the zod schemas.                                  |
| Validation      | zod 4 in `packages/shared`                                                            | One schema per concept is the validation, the TypeScript type and the API documentation.                          |
| Storage         | SQLite (better-sqlite3) + Drizzle ORM                                                 | Real SQL with typed queries and zero setup; seeded from `data/clinicians.json`.                                   |
| Time            | Temporal (built into Node 26)                                                         | Exact time zones and daylight-saving math for "available within the hour" and time windows.                       |
| Explanations    | OpenAI Responses API, `gpt-6.2-sol` at low reasoning effort, with a template fallback | OpenAI's balanced default for quality and cost; one short call per match, cached. The endpoint works with no key. |
| Tests           | Vitest                                                                                | 135 tests across schemas, engine and API.                                                                         |
| Lint and format | Biome                                                                                 | One fast tool for both.                                                                                           |
| CI              | GitHub Actions                                                                        | Lint, typecheck, test and web build on every push and pull request.                                               |
| Hosting         | Vercel (web), Railway with a volume (API + SQLite)                                    | Simple deploys; the volume keeps the SQLite file between deploys.                                                 |

## Repository layout

```
.
├─ apps/
│  ├─ web/        Next.js: patient app + Care team console
│  └─ api/        Hono: matching API, care flow, ops API, mock scheduling vendor, feed
├─ packages/
│  ├─ shared/     zod schemas, types and vocabulary (states, insurers, specialties…)
│  └─ engine/     pure matching logic, fully unit-tested
├─ data/          clinicians.json (83 fictional clinicians)
├─ scripts/       roster generator, coverage report, worked-example runner
├─ docs/          this documentation
└─ deck/          slides for the live walkthrough
```

## Designed to scale

- **States and providers.** Candidates are filtered by state in SQL before scoring. Today that filter reads the licensed states from each profile's JSON, which is fine for the demo roster (about 8 ms per match at p50); at a larger scale, a state-license table with an index would replace it. Scoring is linear in the candidates for one state, and candidate sets can be cached per state and appointment type.
- **Algorithm complexity.** Features are a registry. Adding one (the clinical match score is already there behind a flag) means one function, one weight and one test. A learned model could be added as another feature without changing the pipeline.
- **Traffic.** The engine keeps no state, so API instances scale horizontally. SQLite becomes Postgres; the audit log becomes an append-only table streamed to the warehouse with retention rules.
- **Operations.** Weights and overrides live in the database, versioned, and are changed from the console without a deploy.
