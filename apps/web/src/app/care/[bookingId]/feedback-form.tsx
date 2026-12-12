"use client";
/**
 * Post-session feedback. Required before a switch: the answers feed the switching rules
 * (continue · encourage a second session · re-match · urgent re-match).
 */
import { CONTINUE_ANSWERS, FEEDBACK_REASONS, type FeedbackReason } from "@luna/shared";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { sendFeedback } from "@/app/actions";
import { Button, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

const RATINGS = [
  { value: 1, label: "Not well" },
  { value: 2, label: "Not great" },
  { value: 3, label: "Okay" },
  { value: 4, label: "Good" },
  { value: 5, label: "Very well" },
];

const CONTINUE_LABELS: Record<(typeof CONTINUE_ANSWERS)[number], string> = {
  yes: "Yes",
  unsure: "Not sure yet",
  no: "No",
};

export function FeedbackForm({ bookingId, firstName }: { bookingId: string; firstName: string }) {
  const router = useRouter();
  const [rating, setRating] = useState<number | null>(null);
  const [answer, setAnswer] = useState<(typeof CONTINUE_ANSWERS)[number] | null>(null);
  const [reasons, setReasons] = useState<FeedbackReason[]>([]);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const askWhy = answer !== null && (answer !== "yes" || (rating ?? 5) <= 3);

  return (
    <form
      className="mt-6 space-y-7"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await sendFeedback({
            booking_id: bookingId,
            rating,
            continue_with_clinician: answer,
            reasons: askWhy ? reasons : [],
            comment: comment.trim() || undefined,
          });
          if ("error" in result && result.error) setError(result.error);
          else router.refresh();
        });
      }}
    >
      <fieldset>
        <legend className="font-semibold text-teal-900">How did it feel?</legend>
        <div className="mt-3 grid grid-cols-5 gap-2">
          {RATINGS.map((r) => (
            <label key={r.value} className={pill(rating === r.value)}>
              <input
                type="radio"
                name="rating"
                className="sr-only"
                checked={rating === r.value}
                onChange={() => setRating(r.value)}
              />
              <span className="block text-lg font-bold">{r.value}</span>
              <span className="block text-xs">{r.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-semibold text-teal-900">
          Would you like to keep seeing {firstName}?
        </legend>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {CONTINUE_ANSWERS.map((a) => (
            <label key={a} className={pill(answer === a)}>
              <input
                type="radio"
                name="continue"
                className="sr-only"
                checked={answer === a}
                onChange={() => setAnswer(a)}
              />
              <span className="font-semibold">{CONTINUE_LABELS[a]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {askWhy && (
        <fieldset className="animate-rise">
          <legend className="font-semibold text-teal-900">
            What felt off? <span className="font-normal text-muted">(optional, choose any)</span>
          </legend>
          <div className="mt-3 space-y-2">
            {FEEDBACK_REASONS.map((r) => (
              <label
                key={r.id}
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-teal-800/12 bg-paper px-4 py-2.5 text-[0.95rem] text-teal-900 has-checked:border-teal-700 has-checked:bg-teal-50 has-focus-visible:outline-3 has-focus-visible:outline-amber-400"
              >
                <input
                  type="checkbox"
                  className="size-4 accent-teal-700"
                  checked={reasons.includes(r.id)}
                  onChange={() =>
                    setReasons((current) =>
                      current.includes(r.id)
                        ? current.filter((x) => x !== r.id)
                        : [...current, r.id],
                    )
                  }
                />
                {r.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label className="block">
        <span className="font-semibold text-teal-900">
          Anything else? <span className="font-normal text-muted">(optional)</span>
        </span>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          maxLength={1000}
          className="mt-2 w-full rounded-xl border border-teal-800/15 bg-paper px-4 py-3 text-teal-900 focus:border-teal-700 focus:outline-none"
          placeholder="Only our care team will see this."
        />
      </label>

      {error && (
        <p role="alert" className="rounded-xl bg-clay-50 px-4 py-3 text-sm text-clay-700">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" disabled={rating === null || answer === null || pending}>
        {pending && <Spinner />} Send feedback
      </Button>
    </form>
  );
}

const pill = (selected: boolean) =>
  cn(
    "cursor-pointer rounded-xl border px-2 py-2.5 text-center text-teal-900 transition",
    "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-amber-400",
    selected
      ? "border-teal-700 bg-teal-50 shadow-[inset_0_0_0_1px_var(--color-teal-700)]"
      : "border-teal-800/15 bg-paper hover:border-teal-700/50",
  );
