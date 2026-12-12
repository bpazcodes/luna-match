# 9. Decisions & trade-offs

The choices most worth discussing, and what this version deliberately leaves out.

## Key decisions

### Load balancing is a bounded nudge, not a weight

**Decision:** load moves a clinician by at most ±2.5 rank points; it never changes the score the patient sees.
**Why:** as a weight (say 20%), a less busy clinician could outrank a clearly better fit. A patient asking for Spanish and postpartum support shouldn't get a weaker match because someone has a lighter week. Within a band of near-equal fits, spreading demand costs the patient nothing.
**Trade-off:** spreading is gentler. If operations needs more, they can raise the cap from the console (up to 10) or boost specific clinicians.

### Only licensing, appointment type and capacity are hard filters

**Decision:** language, gender, insurance, focus areas and time windows are strong preferences, relaxed one at a time in a fixed order (language last) only when fewer than 3 clinicians meet them all, and always disclosed.
**Why:** the brief allows either ("filter or be matched", "passive matching inputs"). With uneven supply, hard filters turn into empty screens: a Portuguese-speaking patient in Florida with Aetna would see no one. Grouping keeps the spirit of a filter: someone who misses a preference is never a "best match".
**Trade-off:** some patients treat language or gender as non-negotiable. Next step: a per-patient "this is a must" option (below).

### The engine is a pure library

**Decision:** no database, network or clock inside `packages/engine`; the API passes everything in, including the time.
**Why:** same input, same output. That makes the logic easy to test (82 tests), to reuse elsewhere in LunaHub (re-matching, scheduling, retention) and to replay for audit.

### Everything needed to replay is stored with each match

**Decision:** the audit record holds the availability snapshot, each clinician's load, the overrides in force and the configuration version, not just the results.
**Why:** availability and load change every few seconds. Without the snapshot, "why did she get this clinician on Tuesday?" can't be answered on Friday.

### AI writes words, not rankings

**Decision:** ranking is deterministic; an OpenAI model only words the "Why this match?" paragraph, with a template fallback.
**Why:** a ranking has to be explainable, consistent and auditable. Plain-language explanations are where a model adds real value, and the fallback means the feature never breaks the experience.
**Model:** `gpt-6.2-sol`, OpenAI's balanced default for quality and cost, at low reasoning effort. `gpt-6-luna` is the lower-cost option if volume grows; the model is a setting.

### Weights change with urgency

**Decision:** two profiles. Flexible patients get specialty first; immediate patients get availability first.
**Why:** "the right person next month" and "someone today" are different needs, and one set of weights serves neither well.

### SQLite, seeded from JSON

**Decision:** SQLite on a Railway volume, seeded from `data/clinicians.json`.
**Why:** allowed by the brief, real SQL, zero setup for reviewers. The data-source interfaces make Postgres a contained change.

### A mock scheduling vendor that behaves like a real one

**Decision:** separate routes, tables and API key, called over HTTP, with a simulator that changes availability on its own.
**Why:** it proves the integration boundary (and failure modes like "slot just taken") instead of reading a local table and calling it real-time.

## Limitations of this version

| Limitation                                                         | Impact                                                                                                        | Next step                                                                                                      |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| No "must" option for language or gender                            | A patient for whom these are non-negotiable could see close matches that miss them (clearly labelled)         | Intake checkbox that turns the preference into a hard filter, with a Care Navigator path when nobody qualifies |
| Out-of-network close matches have no self-pay price                | Patients can't see what out-of-network would cost                                                             | Add self-pay rates to clinician profiles                                                                       |
| Console access is a shared passcode                                | Fine for a demo only                                                                                          | Single sign-on with roles                                                                                      |
| Replay uses today's clinician profiles                             | A profile edit since the match, or a change to the engine's code, shows up as a difference without saying why | Store a profile snapshot and the engine version with each match                                                |
| Booking trusts the match's eligibility                             | A clinician paused or at capacity after the match can still be booked from it                                 | Recheck the hard rules at booking                                                                              |
| Care Navigation follow-up is simulated                             | Escalations carry a random patient reference, not contact details                                             | Inside LunaHub the patient is signed in, so the escalation links to her account                                |
| Resolving an escalation and activating a version aren't attributed | The record shows that it happened, not who did it or when                                                     | Store who and when for both                                                                                    |
| "Matches this week" is a running count                             | It counts new patients at booking and doesn't age out after 7 days                                            | Derive a rolling count from timestamped bookings                                                               |
| One time zone per state                                            | Patients in the part of Texas or Florida on another time zone see times an hour off                           | Ask for, or detect, the patient's time zone                                                                    |
| Configuration checks live in the console                           | Through the API, an empty relaxation order is accepted, and all weights can be set to zero                    | Validate both in the configuration schema                                                                      |

## What I'd validate first

The weights, the relaxation order and the nudge cap are informed starting points, not validated policy. Before trusting them with patients:

1. **Set a baseline.** Compare against how Care Navigation matches today, and against the simplest rule that could work: the earliest in-network opening. If the engine can't beat that, its complexity isn't earning its keep.
2. **Name the riskiest assumptions.** In order: language and gender as relaxable preferences rather than requirements; the relaxation order; full matches always ranking above close ones (the urgent safety net only covers the 72-hour case); partial focus-area coverage counting as met; and a ±2.5-point nudge being small enough not to matter clinically.
3. **Review cases before any pilot.** A shared set of 30 to 50 synthetic patients, including hard ones (a rare language, thin supply, urgent with no openings, medication), ranked by the engine and reviewed by clinical leads and Care Navigators. Each disagreement becomes a rule change or a test.
4. **Run a limited pilot.** One or two states and a share of new intakes, with Care Navigators able to override, for four to six weeks. Measure booked and attended first sessions, second-session retention, time to first session and switch requests.
5. **Set guardrails that trigger a rollback.** Urgent patients with no opening in 72 hours, recommendations that can't be booked, out-of-network choices the patient didn't want, Care Navigation workload, and new patients concentrating on a few clinicians. If one crosses an agreed threshold, roll back to the previous configuration version.
6. **Read the results with care.** A before-and-after comparison of weight versions is confounded by changing demand and supply, and an A/B split shares the same appointment inventory, so either needs a designed evaluation. The switching rules shape switch rates, so those aren't a direct measure of satisfaction.

## Why not more technology?

No microservices, queues, Redis or ML. The brief's problem is prioritization with clear rules, auditability and operability; a pure function, a relational database and a good console solve it. Each would earn its place at a clear point: caching and queues with traffic, services with team size, machine learning with enough outcome data.
