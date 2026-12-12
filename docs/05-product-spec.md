# 5. Product spec

A lean PRD for the matching engine: problem, users, user stories with acceptance criteria, and scope.

## Problem

A woman looking for perinatal mental health care needs a clinician who is licensed where she lives, takes her insurance, speaks her language, understands what she's going through and can see her soon. Today that match is easy to get wrong in ways that hurt everyone:

- **Patients** wait too long, end up out-of-network, or get a poor fit and drop out after one session.
- **Clinicians** get uneven demand: some are overbooked and burn out while others wait for referrals.
- **Operations and compliance** can't easily answer "why was this patient matched to this clinician?"

## Goal and positioning

> A matching engine compliance can audit, operations can run, and a new mom can use in two minutes.

## Users

| User                                                                               | Needs                                                                                                      |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Patient** (pregnant, postpartum, or navigating fertility, loss or perimenopause) | Find someone right for her quickly, without jargon, and know what to expect.                               |
| **Care Navigator**                                                                 | See who needs a human follow-up (safety, urgent, no match, switching) and act fast.                        |
| **Operations / Technical Operations**                                              | Tune priorities and handle exceptions (leave, ramp-up, credentialing) without engineering. Watch the KPIs. |
| **Compliance Director**                                                            | Reconstruct any match decision, see who changed what, and know what data is held.                          |
| **Clinician** (indirect)                                                           | A fair, sustainable caseload.                                                                              |

## Success metrics

North star: **the share of matches that lead to a booked first session.** Supporting metrics, with their definitions, are in [Metrics](08-metrics.md): full-match rate, top match in-network, top match open within 72 hours, time to match, relaxation and supply-gap counts, switching rate after session 2, clinician utilization spread.

## User stories and acceptance criteria

### Patient

**P1. Tell us what I need, quickly.**
As a patient, I want a short, kind intake so that I can get matched without filling in a long form.

- One topic per step, seven steps (six for medication) ending with a review, with a progress indicator and Back.
- Only what matching needs: state, appointment type, insurance, focus areas, language and clinician gender, preferred times, urgency. No name or contact details.
- Insurance options are limited to plans offered in the chosen state; self-pay is always available.
- Answers survive going back and "Adjust preferences" from the results page.

**P2. Don't ask about focus areas for medication.**
As a patient booking medication management, I shouldn't be asked about clinical needs, because they don't apply.

- Choosing "Medication management" removes the focus-areas step.
- If a client sends `clinical_needs` with a medication request anyway, the API drops them and they never affect the score.

**P3. See my best matches first.**
As a patient, I want to see who fits me best and why, so that I can choose with confidence.

- The page opens with the number of clinicians who match everything I asked for, then those clinicians.
- Each card shows name, credentials, pronouns, match score, next opening and how many of my requests the clinician meets.
- Only clinicians licensed in my state and offering my appointment type ever appear.

**P4. Be honest when nobody fits everything.**
As a patient, I want to know when a result differs from what I asked for, so that I'm not surprised later.

- If fewer than 3 clinicians meet every preference, close matches appear under **More options**, grouped under headings that say how they differ (e.g. "Speak Portuguese · out-of-network").
- A short note explains each relaxed preference and, where it helps, what a Care Navigator can do (out-of-network benefits, interpretation support).
- If nobody meets every preference, the top of the page says so before the results.
- If nobody can serve me at all, I see a Care Navigation message, not an empty list, and the team is alerted.

**P5. Understand why this clinician.**
As a patient, I want a plain-language reason for a match.

- "Why this match?" opens a 2–4 sentence explanation that uses only real facts, never mentions scores or internal rules, and gives no clinical advice.
- Below it, a ✓/✗ list shows each thing I asked for and whether this clinician meets it, one line per focus area and preferred time.
- It always answers, even when the AI service is unavailable (template fallback).

**P6. Book a time that works for me.**
As a patient, I want to pick a slot and book it from my results.

- "See times & book" shows up to 7 days that have openings, in my time zone.
- Booking confirms through the scheduling vendor; if the slot was just taken, I see fresh times instead of an error page.

**P7. Get help if I'm struggling right now.**
As a patient who says I need care as soon as possible, I want to know where to get help immediately.

- With urgency "as soon as possible", the results page shows a calm notice with 988 and the Care Navigator, above the matches.
- If none of my matches can see me within 72 hours but another eligible clinician can, that clinician is added under **Soonest available**, even if they miss a preference.
- If nobody eligible can see me within 72 hours, a Care Navigator is alerted urgently.

**P8. Switch clinicians when it isn't working.**
As a patient, I want a fair way to change clinicians.

- After each session I'm asked for feedback (rating, whether I'd continue, reasons, optional comment) before I can switch.
- Unclear feedback or one bad session: I'm encouraged to try a second session, with a reason.
- Two dissatisfied sessions in a row: new matches are unlocked, without my current clinician, and Care Navigation is told.
- "I felt unsafe or disrespected": I can switch right away, I see 988, and Care Navigation gets an urgent alert.

### Care Navigation

**N1. Know who needs a human.**
As a Care Navigator, I want one inbox of patients who need follow-up.

- Escalations appear for safety concerns (urgent), urgent patients with no opening within 72 hours (urgent), supply gaps, and unlocked re-matches.
- Urgent items are listed first; each links to the match in the audit log and can be marked resolved.
- If a webhook URL is configured, each escalation is also POSTed there (for n8n or Zapier → Asana, GoHighLevel, Slack). The payload carries a random patient reference, never identity.

### Operations

**O1. Tune priorities without a deploy.**
As an operations manager, I want to change how much each factor counts.

- Weights per urgency profile, the load-balancing cap, the full-match threshold, the relaxation order, the result count and the clinical-depth flag are editable in the console.
- A live preview ranks sample patients with the draft next to the active configuration, showing who moves up or down.
- Saving creates a new version with a required note and my name; it can be made active now or later, and any version can be rolled back to.

**O2. Handle exceptions.**
As an operations manager, I want to exclude, pause or boost a clinician for a reason.

- Each override needs a reason, can be limited to states (or insurers, through the API), and can end after 7, 14, 30 or 90 days or never.
- A boost is capped at 5 points, so it can't lift a poor fit over a good one.
- Overrides can be revoked; nothing is deleted. Each match lists the overrides that affected it.

**O3. Keep caseloads fair.**
As an operations manager, I want demand spread across clinicians who fit equally well.

- Load balancing moves a clinician by at most ±2.5 rank points, based on caseload and recent matches.
- The caseload page shows utilization per clinician.

**O4. See how matching is going.**
As an operations manager, I want the key numbers in one place.

- The Overview shows matches, full-match rate, top match in-network, top match open within 72 hours, average top score, match-to-booking rate, open escalations and latency for the last 7 days, plus the live availability feed and which preferences were relaxed most.

### Compliance

**C1. Reconstruct any decision.**
As the Compliance Director, I want to see exactly why a patient got the results they got.

- Every match is stored with its input, configuration version, live availability and load, overrides in force, and every clinician's evaluation, including those excluded and why.
- Replay re-runs the match on those inputs and confirms whether the result is identical.
- Configuration versions and overrides record who made them and when.

**C2. Hold only what's needed.**
As the Compliance Director, I want the system to collect as little personal data as possible.

- The intake collects no name, birth date or contact details; patients are identified by a random reference.
- The AI explanation request carries preferences and fictional clinician facts only, and asks the provider not to store it.

## Out of scope for this prototype

- Patient accounts, authentication and real identity; real access control for the console (demo passcode only).
- Real EHR, scheduling, insurance eligibility or payments.
- Clinical risk screening (the safety layer shows resources; it doesn't assess risk).
- HIPAA compliance. See [Compliance & safety](06-compliance-and-safety.md).

## Open questions for LunaJoy

1. Which preferences should patients be able to mark as "must" (language is the likely one)?
2. What caseload and weekly-match targets do clinical leads consider sustainable?
3. Who should own weight changes, and should they need a second approver?
