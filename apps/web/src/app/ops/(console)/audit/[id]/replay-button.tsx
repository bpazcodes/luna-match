"use client";
/**
 * Re-runs the engine on the stored inputs (same weights version, availability, caseload,
 * overrides) and checks the result is identical. Proves every decision is reproducible.
 */
import { useState, useTransition } from "react";
import { replayMatch } from "@/app/ops/actions";
import { CheckIcon, Spinner } from "@/components/ui";
import type { Replay } from "@/lib/ops";

export function ReplayButton({ matchId }: { matchId: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Replay | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const outcome = await replayMatch(matchId);
            if (outcome.ok) setResult(outcome.data);
            else setError(outcome.error);
          })
        }
        className="inline-flex items-center gap-2 rounded-full bg-teal-800 px-4 py-2 text-sm font-semibold text-paper hover:bg-teal-700 disabled:opacity-60"
      >
        {pending && <Spinner />} Replay this match
      </button>
      <div aria-live="polite" className="max-w-xs text-sm sm:text-right">
        {error && <p className="text-clay-700">{error}</p>}
        {result &&
          (result.identical ? (
            <p className="flex items-start gap-1.5 text-teal-800">
              <CheckIcon />
              <span>
                Identical: same {result.replayed.length} clinicians, order and scores, and the same
                per-clinician evaluation (weights v{result.config_version}).
              </span>
            </p>
          ) : (
            <p className="text-clay-700">
              Different result. Original: {result.original.map((r) => r.score).join(", ")}.
              Replayed: {result.replayed.map((r) => r.score).join(", ")}.
            </p>
          ))}
      </div>
    </div>
  );
}
