/**
 * Switching clinicians: the controlled flow from the brief.
 *
 *  - Feedback is required after each session before a switch is possible.
 *  - Unclear or a first bad session → encourage one more session (early sessions are often bumpy).
 *  - Two dissatisfied sessions in a row (the latest clearly negative) → re-match unlocked
 *    and Care Navigation is alerted.
 *  - Safety exception: "felt unsafe or disrespected" → switch right away, urgent alert.
 */
import type { FeedbackReason, SessionFeedback, SwitchDecision } from "@luna/shared";

type Feedback = Pick<SessionFeedback, "rating" | "continue_with_clinician"> & {
  reasons: readonly FeedbackReason[];
};

export type Sentiment = "positive" | "unclear" | "negative";

export function sentimentOf(feedback: Feedback): Sentiment {
  if (feedback.continue_with_clinician === "no" || feedback.rating <= 2) return "negative";
  if (feedback.continue_with_clinician === "unsure" || feedback.rating === 3) return "unclear";
  return "positive";
}

/**
 * @param history feedback for one patient–clinician pair, oldest first (latest last).
 */
export function decideSwitch(history: readonly Feedback[]): SwitchDecision {
  const latest = history.at(-1);
  if (!latest) return "continue";
  if (latest.reasons.includes("felt_unsafe")) return "urgent_rematch";

  const current = sentimentOf(latest);
  if (current === "positive") return "continue";

  const previous = history.at(-2);
  const consistent = previous !== undefined && sentimentOf(previous) !== "positive";
  if (current === "negative" && consistent) return "rematch_unlocked";

  return "encourage_second_session";
}

/** Whether a decision should notify the Care Navigation team, and how urgently. */
export function escalationFor(decision: SwitchDecision): "urgent" | "normal" | null {
  if (decision === "urgent_rematch") return "urgent";
  if (decision === "rematch_unlocked") return "normal";
  return null;
}

/** What the patient reads after each decision. Warm, plain, and always says what happens next. */
export function switchMessage(decision: SwitchDecision, clinicianFirstName: string): string {
  switch (decision) {
    case "continue":
      return `We're glad it's going well. Your next session with ${clinicianFirstName} is easy to book.`;
    case "encourage_second_session":
      return `Thank you for telling us. First sessions can feel uncertain, and a second one often helps you both settle in. If it still doesn't feel right after that, we'll help you find someone new.`;
    case "rematch_unlocked":
      return `Thank you for giving it another try. Let's find you a better fit. A Care Navigator has been told and may reach out to help.`;
    case "urgent_rematch":
      return `Thank you for telling us. You won't be matched with ${clinicianFirstName} again, and a Care Navigator will contact you shortly. If you are in crisis, call or text 988.`;
  }
}
