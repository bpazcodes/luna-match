"use client";
import { labelOf, STATES } from "@luna/shared";
import { useState, useTransition } from "react";
import { createOverride } from "@/app/ops/actions";
import { Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

type Option = { id: string; name: string; states: string[] };

const TYPES = [
  { id: "pause_new_matches", label: "Pause new matches", hint: "Current patients unaffected" },
  { id: "exclude", label: "Exclude", hint: "Out of matching entirely" },
  { id: "boost", label: "Boost", hint: "Up to +5 rank points" },
] as const;

const field =
  "mt-1 w-full rounded-xl border border-teal-800/15 bg-paper px-3 py-2 text-sm text-teal-900 focus:border-teal-700 focus:outline-none";
const label = "block text-xs font-semibold uppercase tracking-wide text-muted";

export function OverrideForm({ clinicians }: { clinicians: Option[] }) {
  const [type, setType] = useState<(typeof TYPES)[number]["id"]>("pause_new_matches");
  const [clinicianId, setClinicianId] = useState("");
  const [boost, setBoost] = useState(3);
  const [states, setStates] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [days, setDays] = useState(14);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const licensed = clinicians.find((c) => c.id === clinicianId)?.states ?? [];

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        setMessage(null);
        start(async () => {
          const result = await createOverride({
            type,
            clinician_id: clinicianId,
            boost_points: type === "boost" ? boost : undefined,
            states,
            reason,
            expires_in_days: days,
          });
          if (result.ok) {
            setMessage({ ok: true, text: "Saved. It applies to the next match." });
            setReason("");
            setStates([]);
          } else setMessage({ ok: false, text: result.error });
        });
      }}
    >
      <fieldset>
        <legend className={label}>Type</legend>
        <div className="mt-1.5 space-y-1.5">
          {TYPES.map((t) => (
            <label
              key={t.id}
              className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-teal-800/12 px-3 py-2 text-sm has-checked:border-teal-700 has-checked:bg-teal-50"
            >
              <input
                type="radio"
                name="type"
                className="mt-1 accent-teal-700"
                checked={type === t.id}
                onChange={() => setType(t.id)}
              />
              <span>
                <span className="font-semibold text-teal-900">{t.label}</span>
                <span className="block text-xs text-muted">{t.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className={label}>
        Clinician
        <select
          className={field}
          value={clinicianId}
          onChange={(e) => {
            setClinicianId(e.target.value);
            setStates([]);
          }}
          required
        >
          <option value="">Choose…</option>
          {clinicians.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.states.join(", ")})
            </option>
          ))}
        </select>
      </label>

      {type === "boost" && (
        <label className={label}>
          Boost: +{boost} points
          <input
            type="range"
            min={1}
            max={5}
            value={boost}
            onChange={(e) => setBoost(Number(e.target.value))}
            className="mt-2 w-full accent-teal-700"
          />
          <span className="mt-1 block text-xs font-normal normal-case tracking-normal text-muted">
            Changes order only among close fits. A weaker match never jumps a much better one.
          </span>
        </label>
      )}

      {licensed.length > 1 && (
        <fieldset>
          <legend className={label}>Only in (optional)</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {licensed.map((s) => (
              <label
                key={s}
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium",
                  states.includes(s)
                    ? "border-teal-700 bg-teal-50 text-teal-900"
                    : "border-teal-800/15 text-teal-900",
                )}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={states.includes(s)}
                  onChange={() =>
                    setStates((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))
                  }
                />
                {labelOf(STATES, s)}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label className={label}>
        Reason
        <input
          className={field}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Parental leave until March"
          required
          minLength={3}
        />
      </label>

      <label className={label}>
        Ends
        <select className={field} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>In 7 days</option>
          <option value={14}>In 14 days</option>
          <option value={30}>In 30 days</option>
          <option value={90}>In 90 days</option>
          <option value={0}>No end date</option>
        </select>
      </label>

      {message && (
        <p role="status" className={cn("text-sm", message.ok ? "text-teal-800" : "text-clay-700")}>
          {message.text}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-amber-400 px-4 py-2.5 text-sm font-semibold text-teal-900 hover:bg-amber-300 disabled:opacity-60"
      >
        {pending && <Spinner />} Save override
      </button>
    </form>
  );
}
