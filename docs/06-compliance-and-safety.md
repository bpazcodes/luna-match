# 6. Compliance & safety

The brief asks the engine to "log all match outcomes for auditing and compliance". This page covers what is logged, what personal data is held, how AI is used, the safety layer, and, just as important, what this prototype does **not** claim.

## This is a prototype with fictional data

- All 83 clinicians are fictional. The site says so in its footer.
- The patient flow collects no name, birth date, contact details or free-text history. The only free text is an optional feedback comment after a session.
- It is **not HIPAA compliant** and should never hold real patient information. Audit logging on its own doesn't make a system compliant.

## Audit trail

| Question an auditor asks                                  | Where the answer is                                                                                                                                                                                                                    |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Why did this patient see these clinicians, in this order? | The match's audit record: each clinician's feature scores, weights, fit, load nudge, boost and rank score, plus reason codes. Console → Audit log → match.                                                                             |
| Why wasn't a clinician shown?                             | Every clinician licensed in the state is recorded, with the exclusion reason (not licensed, wrong appointment type, at capacity, not accepting, excluded or paused by an override, continuity) or, if eligible, the rank they reached. |
| Which rules were in force?                                | The configuration version, every override in force, and which overrides affected this match.                                                                                                                                           |
| What live data did the engine see?                        | The availability snapshot and each clinician's caseload and match count at that moment.                                                                                                                                                |
| Can you prove it?                                         | Replay re-runs the engine on the stored inputs and stored configuration and reports "Identical" or the differences.                                                                                                                    |
| Who changed the rules?                                    | Configuration versions and overrides record author, note or reason, and time. Revoked overrides keep `revoked_by` and `revoked_at`.                                                                                                    |
| Who escalated or resolved what?                           | Escalations record type, priority, summary and status. Who resolved them isn't recorded yet.                                                                                                                                           |

Audit records are append-only in normal operation (the demo has a "Reset demo data" button for reviewers).

### Before production

- **Console access** is a shared passcode with a typed name. Production needs single sign-on, roles (who can change weights, who can only view) and an access log.
- **Replay inputs.** Replay uses the stored availability, load, overrides and configuration, but today's clinician profiles, and the engine's code version isn't stored. A profile edit or code change since the match shows up as a difference. Production would store a profile snapshot and the engine version with each match.
- **Attribution.** Configuration versions and overrides record who made them; resolving an escalation and activating a version don't yet record who did it or when.
- **Care Navigation follow-up.** Escalations carry a random patient reference, not contact details, so in this prototype nobody can actually be reached. Inside LunaHub the patient would be signed in, and the escalation would link to her account.
- **Retention.** No retention or deletion policy is implemented. Production would stream audit records to a warehouse with a defined retention period.

## Data minimization

| Data                                         | Held? | Notes                                                                        |
| -------------------------------------------- | ----- | ---------------------------------------------------------------------------- |
| Patient identity (name, birth date, contact) | No    | Not asked for.                                                               |
| Patient reference                            | Yes   | Random (`pt_…`), links one journey's match, bookings, feedback and re-match. |
| Matching preferences                         | Yes   | Needed to explain and replay the match.                                      |
| Feedback                                     | Yes   | Rating, would-continue, reason codes, optional comment.                      |
| Clinician data                               | Yes   | Fictional.                                                                   |

**Escalation webhooks** (when configured) carry the escalation type, priority, a summary and the patient reference, never identity.

## AI use

AI is used for one thing: wording the "Why this match?" paragraph.

- **It doesn't decide anything.** The engine ranks deterministically; the model receives the finished breakdown and puts it into plain words.
- **What is sent:** the patient's matching preferences (state, insurance, language, focus areas, times, urgency) and the fictional clinician's profile facts and match breakdown. No name, contact details or patient reference.
- **Not stored for later retrieval:** each request sets `store: false`. The provider may still keep data for a limited time for abuse monitoring under its own policy; only a zero-data-retention agreement removes that.
- **Guardrails in the prompt:** use only the facts provided, no invented experience or outcomes, no scores or internal rules, no diagnosis, clinical advice or promises.
- **Always a fallback:** no key, an error, a timeout, a refusal or an incomplete answer all fall back to a template. Each explanation records whether it came from the model or the template, and which model.

**In production:** use a provider and plan covered by a Business Associate Agreement, keep zero-data-retention settings, and review a sample of explanations regularly.

## Safety layer

LunaJoy serves women during pregnancy and after birth, when risk can rise quickly. The prototype keeps the safety layer light and honest:

- **Urgent intake:** choosing "as soon as possible" shows a calm notice with **988** (Suicide & Crisis Lifeline, call or text) and the Care Navigator, above the results. The urgent weight profile puts availability first.
- **No opening soon:** if none of an urgent patient's matches can see her within 72 hours, the soonest eligible clinician is added under "Soonest available"; if nobody eligible can, Care Navigation gets an **urgent** escalation.
- **Feedback safety exception:** "I felt unsafe or disrespected" lets the patient switch right away, shows 988, leaves that clinician out of the re-match results, and sends an **urgent** escalation.
- **Error pages** include the 988 link.

What it doesn't do: assess clinical risk, replace a clinician's judgment or screen for crisis. Those belong to clinical workflows with clinical oversight.

## Fairness

- **Hard rules are only what must be rules** (licensing, appointment type, capacity, clinician availability settings, operator exclusions).
- **Business priorities can't override patient fit.** Load balancing is capped at ±2.5 points and boosts at 5, and full matches always rank above close matches.
- **Relaxation is disclosed** on every card and in section headings; patients are never shown a weaker fit without being told how it differs.
- **Overrides need a reason** and are visible on every match they touch.
