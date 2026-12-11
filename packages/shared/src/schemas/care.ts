import { z } from "zod";

// ── Mock scheduling service ─────────────────────────────────────────────────

export const SLOT_STATUSES = ["open", "booked"] as const;

export const SlotSchema = z.object({
  id: z.string(),
  clinician_id: z.string(),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  status: z.enum(SLOT_STATUSES),
});
export type Slot = z.infer<typeof SlotSchema>;

export const BOOKING_STATUSES = ["confirmed", "completed", "cancelled", "switched"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BookingSchema = z.object({
  id: z.string(),
  slot_id: z.string(),
  clinician_id: z.string(),
  match_id: z.string(),
  patient_ref: z.string(),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  /** `switched`: the patient later moved to another clinician. */
  status: z.enum(BOOKING_STATUSES),
  created_at: z.iso.datetime(),
});
export type Booking = z.infer<typeof BookingSchema>;

// ── Post-session feedback & switching (brief: "Switching Clinicians – Controlled Flow") ──

export const CONTINUE_ANSWERS = ["yes", "unsure", "no"] as const;

export const FEEDBACK_REASONS = [
  { id: "not_heard", label: "I didn't feel heard" },
  { id: "approach", label: "Their approach isn't right for me" },
  { id: "expertise", label: "They don't know enough about what I'm going through" },
  { id: "scheduling", label: "Their schedule doesn't work for me" },
  { id: "language_culture", label: "Language or cultural fit" },
  /** Safety exception: switch right away and alert Care Navigation urgently. */
  { id: "felt_unsafe", label: "I felt unsafe or disrespected" },
] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number]["id"];
export const FEEDBACK_REASON_IDS = FEEDBACK_REASONS.map((r) => r.id) as [
  FeedbackReason,
  ...FeedbackReason[],
];

export const SessionFeedbackSchema = z.object({
  booking_id: z.string(),
  rating: z.number().int().min(1).max(5),
  continue_with_clinician: z.enum(CONTINUE_ANSWERS),
  reasons: z.array(z.enum(FEEDBACK_REASON_IDS)).default([]),
  comment: z.string().max(1000).optional(),
});
export type SessionFeedback = z.infer<typeof SessionFeedbackSchema>;

/** What the switching rules decide after a piece of feedback. */
export const SWITCH_DECISIONS = [
  "continue", // happy: keep going
  "encourage_second_session", // unclear or first negative: suggest one more session
  "rematch_unlocked", // consistent dissatisfaction: offer new matches + alert Care Navigation
  "urgent_rematch", // safety exception: switch now + urgent alert
] as const;
export type SwitchDecision = (typeof SWITCH_DECISIONS)[number];

// ── Care Navigation escalations (webhook to Asana / GHL / n8n) ──────────────

export const EscalationSchema = z.object({
  id: z.string(),
  created_at: z.iso.datetime(),
  type: z.enum(["rematch_requested", "safety_concern", "supply_gap", "urgent_intake"]),
  priority: z.enum(["normal", "urgent"]),
  patient_ref: z.string(),
  summary: z.string(),
  /** Where it was delivered: the built-in mock inbox or a real webhook URL. */
  target: z.enum(["mock_inbox", "webhook"]),
  delivery_status: z.enum(["delivered", "failed"]),
  status: z.enum(["open", "resolved"]),
});
export type Escalation = z.infer<typeof EscalationSchema>;
