import {
  APPOINTMENT_TYPES,
  GENDER_PREFERENCES,
  INSURERS,
  LANGUAGES,
  labelOf,
  type MatchResponse,
  type MatchResult,
  SELF_PAY,
  SPECIALTIES,
  STATES,
  TIME_SLOTS,
} from "@luna/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  Avatar,
  Card,
  Chip,
  ClockIcon,
  CrisisNotice,
  DiffIcon,
  InfoIcon,
  Notice,
  ScoreRing,
} from "@/components/ui";
import { ApiError, matchApi } from "@/lib/api";
import { timezoneOf } from "@/lib/format";
import { MatchActions } from "./match-actions";

export const metadata: Metadata = { title: "Your matches" };

export default function MatchesPage(props: PageProps<"/matches/[id]">) {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-12 sm:px-8">
      <Suspense fallback={<ResultsSkeleton />}>
        <Results params={props.params} />
      </Suspense>
    </div>
  );
}

async function Results({ params }: { params: PageProps<"/matches/[id]">["params"] }) {
  const { id } = await params;
  let match: MatchResponse;
  try {
    match = await matchApi.get(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const { intake } = match;
  const timeZone = timezoneOf(intake.state);
  const groups = groupResults(match.results);
  const firstClose = groups.findIndex((g) => g.key.startsWith("close:"));

  return (
    <div className="animate-rise">
      <header className="pt-2">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-teal-700">
          {match.source === "rematch" ? "A fresh start" : "Your matches"}
        </p>
        <h1 className="mt-2 font-display text-4xl leading-tight text-teal-800">
          {match.supply_gap
            ? "We'll help you find care"
            : match.source === "rematch"
              ? "Here are some new clinicians for you"
              : `${match.results.length} clinicians who fit you`}
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {preferenceChips(match).map((chip) => (
            <Chip key={chip} tone="plain">
              {chip}
            </Chip>
          ))}
          <Link
            href="/intake?review=1"
            className="rounded-full px-3 py-1 text-[0.8rem] font-semibold text-teal-700 underline-offset-2 hover:underline"
          >
            Adjust preferences
          </Link>
        </div>
      </header>

      <div className="mt-6 space-y-3">
        {match.show_crisis_resources && <CrisisNotice />}
        {match.relaxations.map((r) => (
          <Notice key={r.preference} tone="warm" icon={<InfoIcon />}>
            {r.message}
          </Notice>
        ))}
      </div>

      {match.supply_gap ? (
        <Card className="mt-8 p-8 text-center">
          <h2 className="font-display text-2xl text-teal-800">
            No clinician can take a new patient here right now
          </h2>
          <p className="mx-auto mt-3 max-w-md leading-relaxed text-teal-900/80">
            We don&rsquo;t currently have{" "}
            {intake.appointment_type === "medication" ? "a prescriber" : "a therapist"} licensed in{" "}
            {labelOf(STATES, intake.state)} with space for new patients. Our Care Navigation team
            has been told and will help you find the right care, including options outside LunaJoy.
          </p>
        </Card>
      ) : (
        <div className="mt-8 space-y-10">
          {groups.map((group, index) => (
            <section key={group.key} aria-labelledby={`group-${index}`}>
              {index === firstClose && (
                <div className="mb-5 border-t border-teal-800/10 pt-8">
                  <h2 className="font-display text-2xl text-teal-800">Close matches</h2>
                  <p className="mt-1 text-[0.95rem] text-muted">
                    Each one differs from what you asked for in a way we spell out below.
                  </p>
                </div>
              )}
              <h3
                id={`group-${index}`}
                className={
                  group.key === "full" || group.key === "current"
                    ? "font-display text-2xl text-teal-800"
                    : "text-sm font-semibold uppercase tracking-[0.1em] text-teal-700"
                }
              >
                {group.label}
              </h3>
              <ol className="mt-4 space-y-4">
                {group.results.map((result) => (
                  <li key={result.clinician_id}>
                    <MatchCard result={result} matchId={match.match_id} timeZone={timeZone} />
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function MatchCard({
  result,
  matchId,
  timeZone,
}: {
  result: MatchResult;
  matchId: string;
  timeZone: string;
}) {
  const availability =
    result.explanation.split(" · ").find((part) => /available|opening/i.test(part)) ??
    "Openings vary";
  const chips = result.overlapping_attributes.filter(
    (o) => o.attribute !== "availability" && o.attribute !== "appointment_type",
  );

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <Avatar name={result.full_name} id={result.clinician_id} />
        <div className="min-w-0 flex-1">
          <h4 className="text-lg font-semibold leading-snug text-teal-900">
            {result.full_name}, {result.credentials}
          </h4>
          <p className="text-sm text-muted">{result.pronouns}</p>
        </div>
        <ScoreRing score={result.score} />
      </div>

      <div className="mt-3 sm:pl-16">
        <p
          className={
            result.available
              ? "inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-teal-900 ring-1 ring-amber-400/50"
              : "inline-flex items-center gap-1.5 rounded-full bg-cream-deep px-3 py-1 text-sm font-medium text-teal-900"
          }
        >
          <ClockIcon /> {availability}
        </p>
      </div>

      <ul className="mt-4 flex flex-wrap gap-2 sm:pl-16" aria-label="What matches">
        {chips.map((o) => (
          <li key={`${o.attribute}-${o.value}`}>
            <Chip>{o.label}</Chip>
          </li>
        ))}
      </ul>

      {result.differences.length > 0 && (
        <ul className="mt-3 space-y-1.5 sm:pl-16" aria-label="What's different">
          {result.differences.map((d) => (
            <li key={d} className="flex items-start gap-2 text-sm text-teal-900/80">
              <span className="mt-px text-amber-400">
                <DiffIcon />
              </span>
              {d}
            </li>
          ))}
        </ul>
      )}

      <MatchActions
        matchId={matchId}
        clinicianId={result.clinician_id}
        firstName={result.full_name.split(" ")[0] ?? result.full_name}
        timeZone={timeZone}
      />
    </Card>
  );
}

function groupResults(results: MatchResult[]) {
  const groups: { key: string; label: string; results: MatchResult[] }[] = [];
  for (const result of results) {
    const group = groups.find((g) => g.key === result.group.key);
    if (group) group.results.push(result);
    else groups.push({ ...result.group, results: [result] });
  }
  return groups;
}

function preferenceChips({ intake }: MatchResponse) {
  return [
    labelOf(APPOINTMENT_TYPES, intake.appointment_type),
    labelOf(STATES, intake.state),
    intake.insurance_provider === SELF_PAY
      ? "Self-pay"
      : labelOf(INSURERS, intake.insurance_provider),
    labelOf(LANGUAGES, intake.language),
    ...(intake.gender_preference === "no_preference"
      ? []
      : [labelOf(GENDER_PREFERENCES, intake.gender_preference)]),
    ...intake.clinical_needs.map((n) => labelOf(SPECIALTIES, n)),
    ...intake.preferred_time_slots.map((t) => labelOf(TIME_SLOTS, t)),
    ...(intake.urgency_level === "immediate" ? ["As soon as possible"] : []),
  ];
}

function ResultsSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Finding your matches">
      <div className="h-4 w-28 animate-pulse rounded-full bg-teal-800/10" />
      <div className="mt-3 h-10 w-80 max-w-full animate-pulse rounded-xl bg-teal-800/10" />
      <div className="mt-8 space-y-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-48 animate-pulse rounded-(--radius-card) bg-paper/80" />
        ))}
      </div>
    </div>
  );
}
