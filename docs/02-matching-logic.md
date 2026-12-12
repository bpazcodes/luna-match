# 2. Matching logic

The scoring formula, the matching strategy and the reasoning behind each rule. The data schemas are in [Data model](03-data-model.md).

All of this lives in `packages/engine`, a pure library: no database, network or clock. The current time is passed in, so the same input always produces the same output.

## The pipeline

```mermaid
flowchart TD
  I["Patient intake<br/>(validated)"] --> H["1 · Hard eligibility<br/>never relaxed"]
  H -->|eligible| F["2 · Seven feature scores<br/>each 0–1"]
  H -->|not eligible| L["Logged with a reason"]
  F --> S["3 · Fit score 0–100<br/>weighted average of the features that apply"]
  S --> R["4 · Rank score<br/>fit + load nudge (±2.5) + override boost (≤5)"]
  R --> G["5 · Order<br/>current clinician → full matches → close matches"]
  G --> X["6 · Relaxation ladder<br/>only if fewer than 3 full matches"]
  X --> U["7 · Urgent safety net<br/>soonest opening if nobody shown is within 72 h"]
  U --> O["8 · Results + explanations<br/>+ audit record"]
```

Three ideas shape everything below:

1. **Eligibility is separate from preference.** Some things are rules (licensing, appointment type, capacity); they decide who can appear at all. Everything else is a preference; it decides order.
2. **The patient's fit comes first.** The score a patient sees is pure patient fit. Business priorities like load balancing and operator boosts can only reorder clinicians who fit about equally well.
3. **Nothing is relaxed silently.** When the engine has to show someone who misses a preference, the patient is told what differs, on the card and in the section heading.

## 1. Hard eligibility (never relaxed)

| Rule                                                                                      | Why it's a rule                                                                             | Logged reason                          |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------- |
| Licensed in the patient's state                                                           | The brief: "Only show providers licensed in the patient's state." Also a legal requirement. | `not_licensed_in_state`                |
| Offers the appointment type (therapist for therapy, prescriber for medication management) | A therapist can't prescribe.                                                                | `wrong_appointment_type`               |
| Below their maximum caseload                                                              | A full clinician can't take the patient.                                                    | `at_capacity`                          |
| Accepting new patients                                                                    | Respects the clinician's own setting.                                                       | `not_accepting_new_patients`           |
| Not excluded or paused by an operator override                                            | Lets operations act on credentialing issues, leave or burnout without a deploy.             | `override_excluded`, `override_paused` |
| Not the clinician the patient is leaving (re-match)                                       | Switching should never show the same person again.                                          | `continuity_excluded`                  |

Every ineligible clinician is still recorded in the audit log with the first reason that applied.

If nobody is eligible, the engine reports a **supply gap**: the patient sees a Care Navigation message instead of an empty list, and an escalation is raised.

## 2. Features

Each feature answers one question about one clinician for one patient, with a score from 0 to 1. A feature that doesn't apply (no gender preference, medication appointment, self-pay) is left out of the formula, so it neither helps nor hurts anyone.

| Feature            | Question                                                                                                                                        | Score                                                                                                | Applies when                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Availability**   | How soon is the earliest open slot?                                                                                                             | Within 1 hour **1.0** · 24 hours **0.85** · 72 hours **0.65** · 7 days **0.3** · later or none **0** | Always                                                                      |
| **Insurance**      | Is the clinician in-network with the patient's insurer?                                                                                         | 1 or 0                                                                                               | The patient isn't self-pay                                                  |
| **Specialty**      | How many of the patient's focus areas does the clinician list?                                                                                  | Share covered (2 of 2 = 1.0, 1 of 2 = 0.5)                                                           | Therapy with at least one need. **Never for medication** (the brief)        |
| **Language**       | Does the clinician speak the patient's language?                                                                                                | 1 or 0                                                                                               | Always                                                                      |
| **Gender**         | Does the clinician match the stated preference?                                                                                                 | 1 or 0                                                                                               | A preference was given                                                      |
| **Time windows**   | Of the patient's preferred windows (mornings, afternoons, evenings, weekends), how many have openings in the next 14 days?                      | Share covered                                                                                        | Windows were chosen                                                         |
| **Clinical depth** | Of the approaches that matter for this patient (perinatal-certified, trauma-informed, culturally responsive), how many does the clinician hold? | Share covered                                                                                        | The `clinical_depth` flag is on and an approach is relevant. Off by default |

Clinical depth is the brief's "Clinical match score (optional / future)": built, tested and switchable from the console, but off until LunaJoy validates the tags.

The availability tiers follow the brief: "open availability in the next 24–72 hours" scores well, and "real-time availability (e.g., within 1 hour)" scores best. The brief's **availability (true/false)** output is `true` when the next opening is within 72 hours.

## 3. Fit score

```
fit = 100 × Σ(weightᵢ × scoreᵢ) / Σ(weightᵢ)      over the features that apply
```

Dividing by the weights that apply keeps every patient's scores on the same 0–100 scale, whether they gave two preferences or six. The **match score shown to the patient is the rounded fit**, nothing else.

### Weights

Weights live in the database as a versioned configuration with one profile per urgency level. Operators change them in the console (with a live preview); every match records which version it used.

| Feature        | Flexible | Immediate | Reasoning                                                                                                                               |
| -------------- | -------: | --------: | --------------------------------------------------------------------------------------------------------------------------------------- |
| Specialty      | **0.28** |      0.16 | For a perinatal practice, a clinician who actually treats postpartum depression or birth trauma matters most when the patient can wait. |
| Insurance      |     0.22 |      0.20 | Brief: high priority. Out-of-network care is a real cost barrier and a common reason people drop out.                                   |
| Availability   |     0.20 |  **0.38** | Brief: high priority. For an urgent patient, being seen today outweighs a perfect specialty fit.                                        |
| Language       |     0.12 |      0.12 | Mostly enforced by grouping (below): a clinician who doesn't speak the patient's language is never a "best match".                      |
| Time windows   |     0.10 |      0.06 | A preference that matters less when the need is urgent.                                                                                 |
| Gender         |     0.08 |      0.08 | Also enforced by grouping.                                                                                                              |
| Clinical depth |     0.10 |      0.05 | Only used when the flag is on.                                                                                                          |

Together, the brief's two "high priority" criteria (availability and insurance) carry 42% of the flexible weight and 58% of the immediate weight. Weights don't need to add up to 1: the formula normalizes them.

## 4. Load balancing: the patient-first guardrail

The brief: "Distribute matches evenly using a 'match count' or session load score. Prevents burnout and traffic funneling" (medium priority).

```
utilization = 0.6 × (active patients / max caseload) + 0.4 × min(1, matches in last 7 days / 6)
load nudge  = 2 × 2.5 × (0.5 − utilization)          → between −2.5 and +2.5 points
rank score  = fit + load nudge + override boost
```

An idle clinician gains up to 2.5 points; a full one loses up to 2.5. Both the cap (`max_nudge_points`) and the weekly target are configurable.

**Why a bounded nudge and not a weight.** If load were a 20% weight, a clinician with a light caseload could outrank a much better fit: a patient who asked for Spanish and postpartum support could get a less suitable clinician just because that clinician is less busy. The nudge only decides between clinicians who fit about equally well, which is exactly where spreading demand is free. The audit log records the nudge separately from the fit, so the effect is always visible.

## 5. Overrides

Operators can add rules on top of scoring from the console. Each one needs a reason, records who created it, can be limited to some states or insurers, and can expire.

| Type              | Effect                                 | Typical use                                       |
| ----------------- | -------------------------------------- | ------------------------------------------------- |
| Exclude           | Not eligible                           | Credentialing issue, license under review         |
| Pause new matches | Not eligible for new patients          | Leave, caseload recovery, burnout                 |
| Boost             | Up to +5 rank points (capped in total) | Ramping up a new clinician in a state with demand |

Re-matching adds two **continuity rules** from the request itself: the clinician being left is excluded, and a returning patient's current clinician is kept first if still eligible.

Every override that affected a match is listed in its audit record, and the full set in force is stored for replay.

## 6. Ranking

Results are ordered by, in turn:

1. **Current clinician first** (continuity of care), when applicable.
2. **Relaxation level.** Full matches (every stated preference at least partly met) come before close matches. Among close matches, missing an easier preference ranks above missing a harder one: someone who speaks Portuguese but is out-of-network ranks above someone in-network who doesn't.
3. **Rank score** (fit + nudge + boost).
4. **Clinician id**, as a deterministic tie-break.

A preference counts as **met** when its score is above zero: covering one of two focus areas, or having openings in one of two windows, still meets it. The patient still sees the difference: the ✓/✗ list under "Why this match?" checks each focus area and time window separately.

**Urgent safety net.** For an urgent patient, if none of the results can see her within 72 hours but another eligible clinician can, the soonest one is added under **Soonest available**, even if they miss a preference. Full matches still come first, so this is what keeps a slow full match from hiding the only fast opening.

## 7. Fallbacks: the relaxation ladder

If fewer than **3** clinicians meet every preference (`min_full_matches`), the engine relaxes preferences one at a time, in this order, until enough qualify or nothing is left to relax:

| Order | Preference   | Why this order                                                            |
| ----- | ------------ | ------------------------------------------------------------------------- |
| 1     | Time windows | The easiest to work around: one session at a different time.              |
| 2     | Gender       | Matters, but less often decisive than clinical focus or cost.             |
| 3     | Specialty    | Many clinicians treat related needs well.                                 |
| 4     | Insurance    | A real cost to the patient, so relaxed late.                              |
| 5     | Language     | Therapy in a language you're not fluent in barely works, so relaxed last. |

The order is configurable. Up to 6 results are shown (`max_results`).

How fallbacks reach the patient:

- **Results are grouped.** "Best matches for you" first, then a **More options** section. Each close-match group has a heading that names how it differs, such as "Speak Portuguese · out-of-network" or "In-network · other times".
- **Each card says how many of the patient's requests it meets**, and "Why this match?" lists each one with a ✓ or ✗, for example "✗ Out-of-network for Aetna".
- **A short note introduces More options** for each relaxed preference, and points to a Care Navigator where one can help (out-of-network benefits, interpretation support). When nobody matched every preference, those notes appear at the top instead.
- **Nobody eligible** → supply gap message and a Care Navigation escalation.

Language and gender are strong preferences rather than hard filters. The brief allows either ("Patients should be able to filter or be matched based on…"; "passive matching inputs"), and a hard language filter would leave, for example, a Portuguese-speaking patient in Florida with almost no one. A per-patient "this is a must" option would be the next step (see [Decisions & trade-offs](09-decisions-and-trade-offs.md)).

## 8. Worked examples

Real output from `pnpm demo:match` against the 83-clinician roster. The script fixes the clock at Monday 14 December 2026, 10:00 a.m. in New York, so the output is reproducible.

### New mom in Texas: Spanish, BCBS, postpartum and anxiety, evenings, flexible

11 of 83 clinicians are eligible.

| #   | Clinician       | Avail. | Ins. | Spec. | Lang. | Time |   Fit (shown) | Load nudge | Rank score | Type  |
| --- | --------------- | -----: | ---: | ----: | ----: | ---: | ------------: | ---------: | ---------: | ----- |
| 1   | Victor Martinez |   0.85 |    1 |     1 |     1 |    1 | 96.7 (**97**) |      −0.53 |      96.21 | full  |
| 2   | Renata Navarro  |   0.85 |    1 |     1 |     1 |    1 | 96.7 (**97**) |      −2.00 |      94.74 | full  |
| 3   | Hannah Salazar  |    1.0 |    1 |     1 |     1 |    0 | 89.1 (**89**) |      +0.54 |      89.67 | close |

Victor's fit, with the flexible weights (gender doesn't apply, clinical depth is off):

```
weights that apply: 0.20 + 0.22 + 0.28 + 0.12 + 0.10 = 0.92
weighted scores:    0.20×0.85 + 0.22×1 + 0.28×1 + 0.12×1 + 0.10×1 = 0.89
fit = 100 × 0.89 / 0.92 = 96.7
```

- **Load balancing at work:** Victor and Renata fit identically. Renata is busier, so her nudge is −2.0 and Victor comes first.
- **Relaxation at work:** only two clinicians meet everything, so time windows were relaxed. Hannah, who is available within the hour but has no evening openings, appears under More options with "Some have openings outside your preferred times."

### Same patient, urgent

With the immediate weights, Hannah's within-the-hour opening lifts her rank score to 94.0, above Victor's 93.3. She **still appears third**, because full matches always come before close matches. The patient also sees the 988 crisis notice.

### Portuguese speaker in Florida: Aetna, prefers a woman, pregnancy

Nobody meets every preference, so the engine relaxes specialty, then insurance, then language. The two Portuguese-speaking clinicians come first even though their fit is lower (41 and 37), because language is relaxed last. An in-network clinician with a fit of 87 who doesn't speak Portuguese comes after them, in its own group with its own heading.

### Medication in Alaska

No prescriber is licensed there: a supply gap. The patient sees a Care Navigation message, and an escalation is raised.

## 9. Explanations

Every result carries the brief's explanation string, built by the engine from the facts it used, for example: _"Licensed in Texas · In-network with Blue Cross Blue Shield · Available today at 7:00 PM · Speaks Spanish · Focuses on postpartum & anxiety · Has evenings open."_ It also carries the overlapping attributes and, for close matches, the differences.

`GET /match/explain` (bonus) writes a warm two-to-four-sentence paragraph for the top match, or any clinician in the results:

- **An OpenAI model writes it** (`gpt-6.2-sol`, low reasoning effort) from the patient's preferences and the engine's breakdown. The ranking is already decided; the model only words it.
- **The prompt forbids** inventing facts, mentioning scores or internal rules, and giving clinical advice.
- **A template answers instead** when there is no API key, or the call fails, times out, is declined or comes back incomplete. The endpoint always answers.
- **Each explanation is cached** per match and clinician, and the source (`llm` or `template`) and model are recorded.
- **No identity is sent:** no name, contact details or patient reference, and the request asks OpenAI not to store the response.

## 10. Switching clinicians (optional flow in the brief)

`packages/engine/src/switching.ts` decides what happens after each session's feedback:

| Feedback                                                      | Decision                   | Patient sees                                 | Care Navigation       |
| ------------------------------------------------------------- | -------------------------- | -------------------------------------------- | --------------------- |
| Positive (rating 4–5, would continue)                         | Continue                   | "Your next session is easy to book."         | —                     |
| Unclear (rating 3 or "not sure"), or a first negative session | Encourage a second session | "First sessions can feel uncertain…"         | —                     |
| Negative after an earlier session that wasn't positive        | Re-match unlocked          | New matches, excluding the current clinician | Normal-priority alert |
| "I felt unsafe or disrespected"                               | Urgent re-match            | Re-match right away, plus 988                | Urgent alert          |

Negative means a rating of 1–2 or "I don't want to continue". Feedback is required after each session before a switch is possible, as the brief asks.

## 11. Safety layer

When `urgency_level` is `immediate`, the results page shows a calm notice with 988 (Suicide & Crisis Lifeline) and the Care Navigator. If none of her matches can see her within 72 hours, the soonest eligible clinician is added under "Soonest available" (see Ranking); if nobody eligible can, an urgent escalation goes to Care Navigation. This prototype does not screen for risk; it makes help visible and gets a human involved without overreaching.
