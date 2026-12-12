"use client";
/**
 * The intake: one question per screen, gentle copy, keyboard friendly.
 *
 * Appointment type comes first so medication patients never see the "what's on your mind"
 * step (needs only shape therapy matches). Answers are kept in sessionStorage so "Adjust
 * preferences" on the results page brings the patient back here with everything filled in.
 */
import {
  APPOINTMENT_TYPES,
  type AppointmentType,
  GENDER_PREFERENCES,
  type GenderPreference,
  type InsuranceChoice,
  insurersForState,
  LANGUAGES,
  type Language,
  labelOf,
  PERINATAL_SPECIALTIES,
  SELF_PAY,
  SPECIALTIES,
  type Specialty,
  STATES,
  type StateCode,
  TIME_SLOTS,
  type TimeSlot,
  URGENCY_LEVELS,
  type UrgencyLevel,
} from "@luna/shared";
import { type ReactNode, useEffect, useState, useTransition } from "react";
import { findMatches } from "@/app/actions";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  Button,
  Card,
  CrisisNotice,
  Spinner,
} from "@/components/ui";
import { cn } from "@/lib/cn";

type Draft = {
  appointment_type?: AppointmentType;
  state?: StateCode;
  insurance_provider?: InsuranceChoice;
  clinical_needs: Specialty[];
  language: Language;
  gender_preference: GenderPreference;
  preferred_time_slots: TimeSlot[];
  urgency_level?: UrgencyLevel;
};

const EMPTY: Draft = {
  clinical_needs: [],
  language: "english",
  gender_preference: "no_preference",
  preferred_time_slots: [],
};

const STORAGE_KEY = "luna:intake";
const MAX_NEEDS = 5;

type StepId = "care" | "state" | "insurance" | "needs" | "person" | "times" | "review";

function stepsFor(draft: Draft): StepId[] {
  const steps: StepId[] = ["care", "state", "insurance", "needs", "person", "times", "review"];
  return draft.appointment_type === "medication" ? steps.filter((s) => s !== "needs") : steps;
}

function isComplete(step: StepId, d: Draft): boolean {
  switch (step) {
    case "care":
      return Boolean(d.appointment_type);
    case "state":
      return Boolean(d.state);
    case "insurance":
      return Boolean(d.insurance_provider);
    case "times":
      return Boolean(d.urgency_level);
    case "review":
      return (["care", "state", "insurance", "times"] as const).every((s) => isComplete(s, d));
    default:
      return true;
  }
}

export function IntakeFlow() {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [stepIndex, setStepIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Restore saved answers (and jump to review when coming back from results).
  useEffect(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    const restored = { ...EMPTY, ...(JSON.parse(saved) as Partial<Draft>) };
    setDraft(restored);
    if (
      new URLSearchParams(window.location.search).has("review") &&
      isComplete("review", restored)
    ) {
      setStepIndex(stepsFor(restored).indexOf("review"));
    }
  }, []);

  const update = (change: Partial<Draft>) => {
    setDraft((current) => {
      const next = { ...current, ...change };
      if (change.state && next.insurance_provider && next.insurance_provider !== SELF_PAY) {
        const offered = insurersForState(change.state).some(
          (i) => i.id === next.insurance_provider,
        );
        if (!offered) next.insurance_provider = undefined;
      }
      if (change.appointment_type === "medication") next.clinical_needs = [];
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
    setError(null);
  };

  const steps = stepsFor(draft);
  const step = steps[Math.min(stepIndex, steps.length - 1)] ?? "care";
  const isLast = step === "review";
  const goTo = (id: StepId) => setStepIndex(steps.indexOf(id));

  const submit = () =>
    startTransition(async () => {
      const result = await findMatches(draft);
      if (result?.error) setError(result.error);
    });

  return (
    <div className="pt-2">
      <Progress current={stepIndex + 1} total={steps.length} />

      <Card className="mt-5 p-6 sm:p-9">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!isComplete(step, draft)) return;
            if (isLast) submit();
            else setStepIndex((i) => i + 1);
          }}
        >
          <div key={step} className="animate-rise">
            {step === "care" && (
              <Question
                title="What kind of care are you looking for?"
                hint="You can always add the other later."
              >
                <RadioCards
                  name="appointment_type"
                  value={draft.appointment_type}
                  onChange={(v) => update({ appointment_type: v })}
                  options={APPOINTMENT_TYPES.map((a) => ({
                    value: a.id,
                    label: a.label,
                    description: a.description,
                  }))}
                />
              </Question>
            )}

            {step === "state" && (
              <Question
                title="Which state do you live in?"
                hint="Clinicians can only see you if they're licensed where you live."
              >
                <RadioCards
                  name="state"
                  columns={3}
                  compact
                  value={draft.state}
                  onChange={(v) => update({ state: v })}
                  options={STATES.map((s) => ({ value: s.id, label: s.label }))}
                />
              </Question>
            )}

            {step === "insurance" && draft.state && (
              <Question
                title="How would you like to pay?"
                hint={`Plans accepted in ${labelOf(STATES, draft.state)}. We'll look for in-network clinicians first.`}
              >
                <RadioCards
                  name="insurance_provider"
                  columns={2}
                  compact
                  value={draft.insurance_provider}
                  onChange={(v) => update({ insurance_provider: v })}
                  options={[
                    ...insurersForState(draft.state).map((i) => ({
                      value: i.id as InsuranceChoice,
                      label: i.label,
                    })),
                    { value: SELF_PAY, label: "I'll pay myself" },
                  ]}
                />
              </Question>
            )}

            {step === "needs" && (
              <Question
                title="What would you like support with?"
                hint={`Choose up to ${MAX_NEEDS}, or skip if you're not sure. There are no wrong answers.`}
              >
                <NeedsPicker
                  values={draft.clinical_needs}
                  onChange={(clinical_needs) => update({ clinical_needs })}
                />
              </Question>
            )}

            {step === "person" && (
              <Question
                title="Who would you feel most comfortable with?"
                hint="We'll look first for clinicians who speak your language."
              >
                <SubLabel>Language for your sessions</SubLabel>
                <RadioCards
                  name="language"
                  columns={3}
                  compact
                  value={draft.language}
                  onChange={(v) => update({ language: v })}
                  options={LANGUAGES.map((l) => ({ value: l.id, label: l.label }))}
                />
                <SubLabel className="mt-7">Clinician&rsquo;s gender (optional)</SubLabel>
                <RadioCards
                  name="gender_preference"
                  columns={2}
                  compact
                  value={draft.gender_preference}
                  onChange={(v) => update({ gender_preference: v })}
                  options={GENDER_PREFERENCES.map((g) => ({ value: g.id, label: g.label }))}
                />
              </Question>
            )}

            {step === "times" && (
              <Question title="When works for you?" hint="Times are in your local time zone.">
                <SubLabel>Preferred times (optional)</SubLabel>
                <CheckCards
                  values={draft.preferred_time_slots}
                  onChange={(preferred_time_slots) => update({ preferred_time_slots })}
                  options={TIME_SLOTS.map((t) => ({
                    value: t.id,
                    label: t.label,
                    description: t.hint,
                  }))}
                />
                <SubLabel className="mt-7">How soon would you like to start?</SubLabel>
                <RadioCards
                  name="urgency_level"
                  value={draft.urgency_level}
                  onChange={(v) => update({ urgency_level: v })}
                  options={URGENCY_LEVELS.map((u) => ({
                    value: u.id,
                    label: u.label,
                    description: u.description,
                  }))}
                />
                {draft.urgency_level === "immediate" && (
                  <div className="mt-5 animate-rise">
                    <CrisisNotice />
                  </div>
                )}
              </Question>
            )}

            {step === "review" && <Review draft={draft} onEdit={goTo} />}
          </div>

          {error && (
            <p role="alert" className="mt-6 rounded-xl bg-clay-50 px-4 py-3 text-sm text-clay-700">
              {error}
            </p>
          )}

          <div className="mt-9 flex items-center justify-between gap-3">
            {stepIndex > 0 ? (
              <Button variant="ghost" onClick={() => setStepIndex((i) => i - 1)}>
                <ArrowLeftIcon /> Back
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" size="lg" disabled={!isComplete(step, draft) || pending}>
              {isLast ? (
                <>
                  {pending ? <Spinner /> : null}
                  {pending ? "Finding your matches…" : "See my matches"}
                </>
              ) : (
                <>
                  {step === "needs" && draft.clinical_needs.length === 0
                    ? "Skip for now"
                    : "Continue"}
                  <ArrowRightIcon />
                </>
              )}
            </Button>
          </div>
        </form>
      </Card>

      <p className="mt-5 text-center text-sm text-muted">
        We don&rsquo;t ask for your name or contact details to show matches.
      </p>
    </div>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────────

function Progress({ current, total }: { current: number; total: number }) {
  return (
    <div>
      <div className="flex justify-between text-sm font-medium text-muted">
        <span>
          Step {current} of {total}
        </span>
      </div>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-teal-800/10"
        role="progressbar"
        aria-label="Intake progress"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={current}
      >
        <div
          className="h-full rounded-full bg-teal-700 transition-[width] duration-500"
          style={{ width: `${(current / total) * 100}%` }}
        />
      </div>
    </div>
  );
}

function Question({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <fieldset>
      <legend className="font-display text-[1.7rem] leading-tight text-teal-800 sm:text-3xl">
        {title}
      </legend>
      {hint && <p className="mt-2 text-[0.95rem] text-muted">{hint}</p>}
      <div className="mt-6">{children}</div>
    </fieldset>
  );
}

function SubLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("mb-3 text-sm font-semibold text-teal-900", className)}>{children}</p>;
}

type Option<T extends string> = { value: T; label: string; description?: string };

const choiceClasses = (compact?: boolean) =>
  cn(
    "group relative flex cursor-pointer items-start gap-3 rounded-2xl border bg-paper text-left transition",
    "border-teal-800/15 hover:border-teal-700/50 hover:bg-teal-50/40",
    "has-checked:border-teal-700 has-checked:bg-teal-50 has-checked:shadow-[inset_0_0_0_1px_var(--color-teal-700)]",
    "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-amber-400",
    compact ? "px-4 py-3" : "px-5 py-4",
  );

function RadioCards<T extends string>({
  name,
  options,
  value,
  onChange,
  columns = 1,
  compact,
}: {
  name: string;
  options: Option<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
  columns?: 1 | 2 | 3;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "grid gap-2.5",
        columns === 2 && "sm:grid-cols-2",
        columns === 3 && "grid-cols-2 sm:grid-cols-3",
      )}
    >
      {options.map((option) => (
        <label key={option.value} className={choiceClasses(compact)}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          <Dot />
          <span>
            <span className="block font-semibold text-teal-900">{option.label}</span>
            {option.description && (
              <span className="mt-0.5 block text-sm text-muted">{option.description}</span>
            )}
          </span>
        </label>
      ))}
    </div>
  );
}

function CheckCards<T extends string>({
  options,
  values,
  onChange,
  max,
  columns = 2,
}: {
  options: Option<T>[];
  values: T[];
  onChange: (values: T[]) => void;
  max?: number;
  columns?: 1 | 2;
}) {
  const full = max !== undefined && values.length >= max;
  return (
    <div className={cn("grid gap-2.5", columns === 2 && "sm:grid-cols-2")}>
      {options.map((option) => {
        const checked = values.includes(option.value);
        return (
          <label
            key={option.value}
            className={cn(choiceClasses(true), full && !checked && "opacity-55")}
          >
            <input
              type="checkbox"
              checked={checked}
              disabled={full && !checked}
              onChange={() =>
                onChange(
                  checked ? values.filter((v) => v !== option.value) : [...values, option.value],
                )
              }
              className="sr-only"
            />
            <Tick />
            <span>
              <span className="block font-semibold text-teal-900">{option.label}</span>
              {option.description && (
                <span className="mt-0.5 block text-sm text-muted">{option.description}</span>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}

function NeedsPicker({
  values,
  onChange,
}: {
  values: Specialty[];
  onChange: (v: Specialty[]) => void;
}) {
  const perinatal = SPECIALTIES.filter((s) => PERINATAL_SPECIALTIES.includes(s.id));
  const other = SPECIALTIES.filter((s) => !PERINATAL_SPECIALTIES.includes(s.id));
  const toOptions = (list: typeof perinatal) =>
    list.map((s) => ({ value: s.id, label: s.patientLabel }));
  return (
    <div>
      <SubLabel>Pregnancy, birth &amp; fertility</SubLabel>
      <CheckCards
        options={toOptions(perinatal)}
        values={values}
        onChange={onChange}
        max={MAX_NEEDS}
      />
      <SubLabel className="mt-7">Everyday mental health</SubLabel>
      <CheckCards options={toOptions(other)} values={values} onChange={onChange} max={MAX_NEEDS} />
      <p className="mt-4 text-sm text-muted" aria-live="polite">
        {values.length} of {MAX_NEEDS} chosen
      </p>
    </div>
  );
}

function Dot() {
  return (
    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-teal-800/30 group-has-checked:border-teal-700">
      <span className="size-2.5 scale-0 rounded-full bg-teal-700 transition group-has-checked:scale-100" />
    </span>
  );
}

function Tick() {
  return (
    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 border-teal-800/30 text-paper transition group-has-checked:border-teal-700 group-has-checked:bg-teal-700">
      <svg
        viewBox="0 0 16 16"
        className="size-3.5 opacity-0 group-has-checked:opacity-100"
        aria-hidden="true"
      >
        <path
          d="m3.5 8.5 3 3 6-7"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function Review({ draft, onEdit }: { draft: Draft; onEdit: (step: StepId) => void }) {
  const rows: { step: StepId; label: string; value: string }[] = [
    {
      step: "care",
      label: "Care",
      value: labelOf(APPOINTMENT_TYPES, draft.appointment_type ?? ""),
    },
    { step: "state", label: "State", value: labelOf(STATES, draft.state ?? "") },
    {
      step: "insurance",
      label: "Payment",
      value:
        draft.insurance_provider === SELF_PAY
          ? "Paying myself"
          : labelOf(insurersForState(draft.state ?? "CA"), draft.insurance_provider ?? ""),
    },
    ...(draft.appointment_type === "therapy"
      ? [
          {
            step: "needs" as const,
            label: "Support with",
            value: draft.clinical_needs.length
              ? draft.clinical_needs.map((n) => labelOf(SPECIALTIES, n)).join(", ")
              : "Not specified",
          },
        ]
      : []),
    {
      step: "person",
      label: "Clinician",
      value: `${labelOf(LANGUAGES, draft.language)} · ${
        draft.gender_preference === "no_preference"
          ? "Any gender"
          : labelOf(GENDER_PREFERENCES, draft.gender_preference)
      }`,
    },
    {
      step: "times",
      label: "Timing",
      value: [
        draft.preferred_time_slots.map((t) => labelOf(TIME_SLOTS, t)).join(", ") || "Any time",
        labelOf(URGENCY_LEVELS, draft.urgency_level ?? ""),
      ].join(" · "),
    },
  ];

  return (
    <div>
      <h2 className="font-display text-[1.7rem] leading-tight text-teal-800 sm:text-3xl">
        Does this look right?
      </h2>
      <p className="mt-2 text-[0.95rem] text-muted">
        Only your state and type of care are must-haves. Everything else helps us rank, and
        we&rsquo;ll tell you if we had to loosen anything.
      </p>
      <dl className="mt-6 divide-y divide-teal-800/10 rounded-2xl border border-teal-800/10">
        {rows.map((row) => (
          <div key={row.step} className="flex items-start justify-between gap-4 px-5 py-3.5">
            <div>
              <dt className="text-sm text-muted">{row.label}</dt>
              <dd className="mt-0.5 font-medium text-teal-900">{row.value}</dd>
            </div>
            <button
              type="button"
              onClick={() => onEdit(row.step)}
              className="shrink-0 rounded-full px-3 py-1 text-sm font-semibold text-teal-700 hover:bg-teal-50"
              aria-label={`Edit ${row.label.toLowerCase()}`}
            >
              Edit
            </button>
          </div>
        ))}
      </dl>
    </div>
  );
}
