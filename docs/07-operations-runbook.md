# 7. Operations runbook

How the Care team console (`/ops` on the web app) is used day to day. The sign-in is pre-filled in the demo: click **Sign in**. Your name is saved with every change you make.

## Screens

| Screen        | Use it to                                                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Overview**  | Check the last 7 days at a glance, watch live availability changes, see which preferences were relaxed most and where supply gaps happen. |
| **Inbox**     | Work Care Navigation escalations, urgent first.                                                                                           |
| **Audit log** | Find a match by source or state, open its full record, replay it.                                                                         |
| **Caseload**  | See utilization per clinician and which have overrides.                                                                                   |
| **Weights**   | Edit the engine configuration with a live preview; save, activate, roll back.                                                             |
| **Overrides** | Exclude, pause or boost a clinician, with a reason and an end date.                                                                       |

## Playbooks

### A clinician goes on leave

1. **Overrides** → type **Pause new matches** → pick the clinician.
2. Reason: "Parental leave until 15 Jan". Ends in: the closest option, or no end.
3. Save. From the next match on, the clinician isn't offered to new patients; existing bookings are untouched.
4. Revoke the override when they return.

### Ramping up a new clinician in a state with demand

1. **Overrides** → **Boost** → clinician → 2–3 points, "Only in" their state.
2. Reason: "New hire ramp-up, TX". Ends in 30 days.
3. Watch **Caseload**: utilization should rise; the boost ends on its own.

A boost is capped at 5 points in total, so it reorders clinicians who fit about equally well and can't push a poor fit to the top.

### A credentialing or license problem

**Overrides** → **Exclude** → reason with the ticket reference → no end date. Revoke once resolved. Each match that skipped the clinician records the override in its audit record.

### Changing priorities (for example, insurance matters more this quarter)

1. **Weights** → choose the profile (flexible or immediate) → move the sliders. Shares update as you go.
2. Check the **preview**: sample patients ranked with your draft next to the active configuration, with ▲ ▼ and "new" markers. Close matches stay below full matches, so scores can change without the order changing.
3. Write a note (why you changed it) and **Save**. Choose "Make it active now" or save inactive for someone else to review.
4. To undo, open version history and **Activate** the previous version. Every match records the version it used.

### Working the inbox

| Escalation                                                    | Priority                                   | What to do                                                                                                                                               |
| ------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Safety concern ("felt unsafe or disrespected")                | Urgent                                     | Contact the patient the same day. The clinician is already left out of their re-match results; follow the clinical safety policy for the clinician side. |
| Urgent intake, no opening within 72 hours                     | Urgent                                     | Find the patient an earlier slot (cancellation list, a clinician with flexibility), or point to interim support.                                         |
| Supply gap (nobody can serve this state and appointment type) | Normal, or urgent if the patient is urgent | Offer the waitlist and outside options. Log the state for recruiting.                                                                                    |
| Re-match requested (two dissatisfied sessions)                | Normal                                     | Check in with the patient; help them choose from the new matches.                                                                                        |

Open the linked match from the escalation to see what the patient saw, then **Resolve** it. The prototype records that it was resolved, not by whom.

If `ESCALATION_WEBHOOK_URL` is set on the API, each escalation is also POSTed there as JSON. That's how it would reach Asana, GoHighLevel or Slack through an n8n or Zapier workflow.

### Answering "why did this patient get this clinician?"

1. **Audit log** → filter by state or source, or open the match from an escalation.
2. The record shows the intake, the decisions (relaxations, overrides in force, continuity) and a table of every eligible clinician with each feature's score and weight, fit, load nudge, boost and rank. Ineligible clinicians are listed with their reason.
3. **Replay** confirms the same inputs give the same result.

### Demo controls

- **Live feed**: pause, resume or step one event from the Overview.
- **Reset demo data**: puts the database back to the seed (asks to confirm). Use it before a walkthrough.

## Configuration reference

API environment variables (`apps/api/.env.example`):

| Variable                           | Default                  | Purpose                                                   |
| ---------------------------------- | ------------------------ | --------------------------------------------------------- |
| `PORT`                             | 4000                     | API port                                                  |
| `WEB_ORIGIN`                       | `*`                      | Allowed browser origin (CORS)                             |
| `DATABASE_PATH`                    | `apps/api/.data/luna.db` | SQLite file; on Railway, a path on the mounted volume     |
| `OPENAI_API_KEY`                   | —                        | Turns on AI explanations; without it the template is used |
| `EXPLAIN_MODEL`                    | `gpt-6.2-sol`            | OpenAI model for explanations                             |
| `OPS_PASSCODE`                     | `luna-ops-demo`          | Shared console passcode (demo-grade)                      |
| `SCHEDULING_API_KEY`               | `mock-scheduling-key`    | The mock vendor's API key                                 |
| `SCHEDULING_BASE_URL`              | empty                    | Empty = call the vendor mounted in the same process       |
| `ESCALATION_WEBHOOK_URL`           | empty                    | Optional webhook for escalations                          |
| `FEED_ENABLED`, `FEED_INTERVAL_MS` | true, 6000               | Live availability simulator                               |

Web environment variables (`apps/web/.env.example`):

| Variable            | Default                 | Purpose                                                                               |
| ------------------- | ----------------------- | ------------------------------------------------------------------------------------- |
| `API_URL`           | `http://localhost:4000` | Where the API runs                                                                    |
| `OPS_DEMO_PASSCODE` | `luna-ops-demo`         | Pre-fills the console sign-in; must match `OPS_PASSCODE`; empty turns pre-filling off |
