# Luna Match: smart clinician matching

**A matching engine compliance can audit, operations can run, and a new mom can use in two minutes.**

Built for LunaJoy's technical challenge. It matches patients to clinicians with explainable scoring, keeps the patient's fit first, and makes every decision auditable and every rule operable without a deploy.

> Candidate prototype. All clinicians and data are fictional. Not an official LunaJoy product, and not for real patient information.

## Live demo

|                       | Link                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------- |
| Patient app           | https://luna-match-dun.vercel.app                                                     |
| Care team console     | https://luna-match-dun.vercel.app/ops (sign-in is pre-filled: just click **Sign in**) |
| API docs (Swagger UI) | https://api-production-bf67f4f2.up.railway.app/docs                                   |

Console access is a demo passcode (`luna-ops-demo`), pre-filled on the sign-in page. A real deployment would use single sign-on with roles.

## A five-minute tour

1. **Match.** Open the patient app → **Find my match**. Try _Therapy · Texas · Blue Cross Blue Shield · Postpartum + Anxiety · Spanish · Evenings · Flexible_. The best matches come first; close matches sit under **More options**, each showing how many of your requests it meets.
2. **See fallbacks.** Try _Therapy · Florida · Aetna · Pregnancy · Portuguese · Woman_. Nobody fits everything, so results are grouped under headings like "Speak Portuguese · out-of-network", with Care Navigator next steps.
3. **Ask why.** Click **Why this match?** on a card for a plain-language explanation and a ✓/✗ list of everything you asked for.
4. **Book and switch.** **See times & book** → pick a slot. On the care page, use the demo control to complete the session, then give feedback: "not sure" encourages a second session; two dissatisfied sessions unlock new matches.
5. **Operate.** Open `/ops`: live KPIs and availability feed, the Care Navigation inbox, the **audit log** (open a match, see every clinician's scores, click **Replay**), **Weights** (move a slider and watch the preview re-rank), **Overrides**.
6. **Urgent and edge cases.** Choose "As soon as possible" to see the 988 notice and the urgent weights; _Medication · Alaska_ shows the supply-gap path.

## What's inside

| What                                                                                      | Where                                                                                |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `POST /match`, `GET /clinicians`, `GET /match/explain`                                    | `apps/api`, documented in Swagger UI and [docs/04-api.md](docs/04-api.md)            |
| Patient app: intake, results, "Why this match?", booking, feedback and switching          | `apps/web`                                                                           |
| Scoring, prioritization, load balancing, overrides, fallbacks                             | `packages/engine` · [docs/02-matching-logic.md](docs/02-matching-logic.md)           |
| Care team console: KPIs, Care Navigation inbox, audit log with replay, weights, overrides | `apps/web` (`/ops`) · [docs/07-operations-runbook.md](docs/07-operations-runbook.md) |
| Mock scheduling vendor and live availability feed                                         | `apps/api` · [docs/01-architecture.md](docs/01-architecture.md)                      |
| Audit trail, data minimization, AI use and safety                                         | [docs/06-compliance-and-safety.md](docs/06-compliance-and-safety.md)                 |

The full documentation index is in [docs/](docs/README.md).

### How matching works, in short

1. **Rules first:** only clinicians licensed in the patient's state, offering the appointment type, with capacity and accepting new patients.
2. **Then fit:** seven features scored 0–1 (availability, insurance, specialty, language, gender, time windows, and an optional clinical-depth score), combined as a weighted average into a 0–100 match score. Weights change with urgency.
3. **Then fairness:** load balancing nudges near-equal fits by at most ±2.5 points; it never lifts a weaker fit over a better one.
4. **Honest fallbacks:** if fewer than 3 clinicians meet every preference, preferences are relaxed one at a time (time windows first, language last), and the patient is told what differs.
5. **Audited:** every match stores its inputs, live snapshots, configuration version and every clinician's evaluation, and can be replayed.

## Architecture

```mermaid
flowchart LR
  P["Patient app + Care team console<br/>Next.js · Vercel"] -->|HTTP| API["API · Node + Hono · Railway"]
  API --> E["Matching engine<br/>pure TypeScript library"]
  API --> DB[("SQLite<br/>seeded from JSON")]
  API -->|HTTP + API key| S["Mock scheduling vendor<br/>+ live availability feed"]
  API -->|breakdown only| AI["OpenAI<br/>(template fallback)"]
  API -.->|webhook| W["n8n / Zapier → Asana, GHL, Slack"]
```

TypeScript end to end: Next.js 16, Node 26 with Hono and OpenAPI, zod schemas shared by API and UI, SQLite with Drizzle, Vitest, Biome, GitHub Actions. Details and reasoning in [docs/01-architecture.md](docs/01-architecture.md).

```
apps/web        patient app + Care team console
apps/api        matching API, care flow, ops API, mock scheduling vendor, live feed
packages/engine pure matching logic (no I/O), 82 tests
packages/shared zod schemas, types, vocabulary
data/           83 fictional clinicians
docs/           architecture, matching logic, data model, API, PRD, compliance, runbook, metrics, decisions
deck/           slides for the live walkthrough
```

## Run it locally

Requirements: **Node 26** (see `.nvmrc`; the engine uses its built-in `Temporal`) and **pnpm 11**. Node 26 no longer bundles Corepack, so install pnpm with npm if you don't have it:

```bash
nvm install            # or any other way to get Node 26
npm install -g pnpm@11
```

Then, from the repository folder:

```bash
pnpm install
pnpm dev
```

- Patient app: http://localhost:3000 · Care team console: http://localhost:3000/ops
- API: http://localhost:4000 · Swagger UI: http://localhost:4000/docs

The API creates and seeds its SQLite database on first start. No environment variables are needed: everything has a local default. To turn on AI explanations, copy `apps/api/.env.example` to `apps/api/.env` and set `OPENAI_API_KEY`; without it, a template writes them.

| Command                | What it does                                      |
| ---------------------- | ------------------------------------------------- |
| `pnpm dev`             | API and web app with hot reload                   |
| `pnpm test`            | All 135 tests (schemas, engine, API)              |
| `pnpm typecheck`       | TypeScript across the workspace                   |
| `pnpm lint`            | Biome lint and format check                       |
| `pnpm demo:match`      | Prints the worked examples used in the docs       |
| `pnpm report:coverage` | Clinician coverage by state, language and insurer |

## Deploying

- **API → Railway.** Root: repository; start: `pnpm --filter @luna/api start`. No build step is needed (the API runs TypeScript with tsx), so set the build command to a no-op, e.g. `RAILPACK_BUILD_CMD="echo skip"`; otherwise the default build also compiles the web app. Add a volume and set `DATABASE_PATH` to a file on it (e.g. `/data/luna.db`). Set `WEB_ORIGIN` to the web URL, and optionally `OPENAI_API_KEY` and `OPS_PASSCODE`.
- **Web → Vercel.** Root directory: `apps/web`. Set `API_URL` to the Railway URL. If you change `OPS_PASSCODE`, set `OPS_DEMO_PASSCODE` to match, or leave it empty to turn off the pre-filled sign-in.

## Limitations

This is a prototype: clinicians and data are fictional, scheduling runs against a mock vendor, console access is a shared demo passcode, and it isn't HIPAA compliant. The limitations of this version, the trade-offs behind them and what I'd validate first are in [docs/09-decisions-and-trade-offs.md](docs/09-decisions-and-trade-offs.md).

## How this was built

Built with AI assistance (Claude Code), with the product decisions, priorities and reviews made by me.

## Author

Bruno Pazzim · [LinkedIn](https://www.linkedin.com/in/brunopazzim/)
