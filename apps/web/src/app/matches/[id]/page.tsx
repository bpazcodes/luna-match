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
  CheckIcon,
  Chip,
  ClockIcon,
  CrisisNotice,
  DiffIcon,
  InfoIcon,
  ScoreRing,
} from "@/components/ui";
import { ApiError, matchApi } from "@/lib/api";
import { buildBreakdown } from "@/lib/breakdown";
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
  const fullCount = match.results.filter((r) => r.match_type === "full").length;
  const closeCount = match.results.length - fullCount;

  return (
    <div className="animate-rise">
      <header className="pt-2">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-teal-700">
          {match.source === "rematch" ? "A fresh start" : "Your matches"}
        </p>
        <h1 className="mt-2 font-display text-4xl leading-tight text-teal-800">
          {match.supply_gap
            ? "We'll help you find care"
            : fullCount === 0
              ? "Here are your closest fits"
              : match.source === "rematch"
                ? "Here are some new clinicians for you"
                : fullCount === 1
                  ? "1 clinician who fits you"
                  : `${fullCount} clinicians who fit you`}
        </h1>
        {!match.supply_gap && (
          <p className="mt-2 text-[1.05rem] text-teal-900/80">
            {fullCount === 0
              ? "No one matched every preference right now. Each card shows what's different."
              : closeCount > 0
                ? `Plus ${closeCount} more ${closeCount === 1 ? "option" : "options"} below, if you'd like more choice.`
                : "Each one matches what you asked for."}
          </p>
        )}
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

      {match.show_crisis_resources && (
        <div className="mt-6">
          <CrisisNotice />
        </div>
      )}

      {match.supply_gap ? (
        <Card className="mt-8 p-8 text-center">
          <h2 className="font-display text-2xl text-teal-800">
            No clinician can take a new patient here right now
          </h2>
          <p className="mx-auto mt-3 max-w-md leading-relaxed text-teal-900/80">
            We don&rsquo;t currently have{" "}
            {intake.appointment_type === "medication" ? "a prescriber" : "a therapist"} licensed in{" "}
            {labelOf(STATES, intake.state)} with space for new patients. Our Care Navigation team
            has been alerted and can help you find the right care, including options outside
            LunaJoy.
          </p>
        </Card>
      ) : (
        <div className="mt-8 space-y-10">
          {groups.map((group, index) => (
            <section key={group.key} aria-labelledby={`group-${index}`}>
              {index === firstClose && (
                <MoreOptionsIntro relaxations={match.relaxations} standalone={firstClose === 0} />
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
              {group.key === "soonest" && (
                <p className="mt-1 text-sm text-teal-900/75">
                  None of the clinicians above can see you in the next 3 days. This one can, though
                  they don&rsquo;t match everything you asked for.
                </p>
              )}
              <ol className="mt-4 space-y-4">
                {group.results.map((result) => (
                  <li key={result.clinician_id}>
                    <MatchCard
                      result={result}
                      intake={intake}
                      matchId={match.match_id}
                      timeZone={timeZone}
                    />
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
  intake,
  matchId,
  timeZone,
}: {
  result: MatchResult;
  intake: MatchResponse["intake"];
  matchId: string;
  timeZone: string;
}) {
  const availability =
    result.explanation.split(" · ").find((part) => /available|opening/i.test(part)) ??
    "Openings vary";
  const { items, summary } = buildBreakdown(intake, result);
  const allMet = items.every((i) => i.met);

  return (
    <Card className="p-5 sm:p-6">
      {/* Avatar · name and details · score. On wider screens the details sit right under
          the name; on phones they run full width below. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-4 gap-y-3">
        <Avatar name={result.full_name} id={result.clinician_id} />
        <div className="self-center sm:self-start">
          <h4 className="text-lg font-semibold leading-snug text-teal-900">
            {result.full_name}, {result.credentials}
          </h4>
          <p className="text-sm text-muted">{result.pronouns}</p>
        </div>
        <div className="sm:row-span-2">
          <ScoreRing score={result.score} />
        </div>

        <div className="col-span-3 flex flex-col items-start gap-2 sm:col-span-1 sm:col-start-2">
          <p
            className={
              result.available
                ? "inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-teal-900 ring-1 ring-amber-400/50"
                : "inline-flex items-center gap-1.5 rounded-full bg-cream-deep px-3 py-1 text-sm font-medium text-teal-900"
            }
          >
            <ClockIcon /> {availability}
          </p>
          <p className="flex items-center gap-1.5 text-sm text-teal-900/80">
            <span className={allMet ? "text-teal-700" : "text-amber-400"}>
              {allMet ? <CheckIcon /> : <DiffIcon />}
            </span>
            {summary}
          </p>
        </div>
      </div>

      <MatchActions
        matchId={matchId}
        clinicianId={result.clinician_id}
        firstName={result.full_name.split(" ")[0] ?? result.full_name}
        timeZone={timeZone}
        checklist={items}
      />
    </Card>
  );
}

/**
 * Opens the close-matches section: why these clinicians are here, framed as extra choice.
 * When nobody matched every preference it sits at the top, without the divider.
 */
function MoreOptionsIntro({
  relaxations,
  standalone,
}: {
  relaxations: MatchResponse["relaxations"];
  standalone: boolean;
}) {
  return (
    <div className={standalone ? "mb-6" : "mb-6 border-t border-teal-800/10 pt-8"}>
      {!standalone && (
        <>
          <h2 className="font-display text-2xl text-teal-800">More options</h2>
          <p className="mt-1 text-[0.95rem] text-teal-900/80">
            Close fits, in case you&rsquo;d like more choice. Each card shows how it differs from
            what you asked for.
          </p>
        </>
      )}
      {relaxations.length > 0 && (
        <ul className="mt-3 space-y-1.5 rounded-2xl bg-paper/70 px-4 py-3 ring-1 ring-teal-800/8">
          {relaxations.map((r) => (
            <li
              key={r.preference}
              className="flex gap-2.5 text-sm leading-relaxed text-teal-900/85"
            >
              <span className="mt-0.5 shrink-0 text-teal-700">
                <InfoIcon />
              </span>
              {r.message}
            </li>
          ))}
        </ul>
      )}
    </div>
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
