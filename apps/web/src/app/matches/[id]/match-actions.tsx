"use client";
/** The two actions on each match card: "Why this match?" and "See times & book". */
import { useState, useTransition } from "react";
import { bookSlot, explainMatch, loadClinician } from "@/app/actions";
import { Button, buttonClasses, SparkIcon, Spinner } from "@/components/ui";
import type { BreakdownItem } from "@/lib/breakdown";
import { cn } from "@/lib/cn";
import { formatDateTime, formatDay, formatTime, zoneLabel } from "@/lib/format";
import { MatchChecklist } from "./match-checklist";

type Panel = "why" | "book" | null;
type Explanation = { text: string; source: "llm" | "template" };
type Profile = { bio: string; years_experience: number; slots: { id: string; start: string }[] };

export function MatchActions({
  matchId,
  clinicianId,
  firstName,
  timeZone,
  checklist,
}: {
  matchId: string;
  clinicianId: string;
  firstName: string;
  timeZone: string;
  /** What the patient asked for, met or not: shown under the explanation. */
  checklist: BreakdownItem[];
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();

  const open = (next: Panel) => {
    setError(null);
    setPanel(panel === next ? null : next);
    if (next === "why" && !explanation) {
      startLoading(async () => {
        const result = await explainMatch(matchId, clinicianId);
        if ("error" in result) setError(result.error ?? null);
        else setExplanation(result);
      });
    }
    if (next === "book" && !profile) {
      startLoading(async () => {
        const result = await loadClinician(clinicianId);
        if ("error" in result) setError(result.error ?? null);
        else setProfile(result);
      });
    }
  };

  const panelId = `panel-${clinicianId}`;

  return (
    <div className="mt-5">
      <div className="flex flex-wrap gap-2.5 sm:pl-16">
        <Button
          variant="primary"
          onClick={() => open("book")}
          aria-expanded={panel === "book"}
          aria-controls={panelId}
        >
          See times &amp; book
        </Button>
        <Button
          variant="secondary"
          onClick={() => open("why")}
          aria-expanded={panel === "why"}
          aria-controls={panelId}
        >
          <SparkIcon /> Why this match?
        </Button>
      </div>

      {panel && (
        <div
          id={panelId}
          className="mt-4 animate-rise rounded-2xl bg-cream/70 p-4 ring-1 ring-teal-800/8 sm:p-5"
        >
          {loading && (
            <p className="flex items-center gap-2 text-sm text-muted" aria-live="polite">
              <Spinner />{" "}
              {panel === "why" ? "Writing a short explanation…" : "Checking live availability…"}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-clay-700">
              {error}
            </p>
          )}

          {panel === "why" && explanation && (
            <div aria-live="polite">
              <p className="leading-relaxed text-teal-900">{explanation.text}</p>
              <p className="mt-3 text-xs text-muted">
                {explanation.source === "llm"
                  ? "Written by AI from your match details. The ranking itself comes from clear, audited rules."
                  : "Summary of your match details."}
              </p>
            </div>
          )}
          {/* The checklist is plain data, so it shows right away, even while the text loads. */}
          {panel === "why" && <MatchChecklist items={checklist} firstName={firstName} />}

          {panel === "book" && profile && (
            <SlotPicker
              profile={profile}
              firstName={firstName}
              timeZone={timeZone}
              onBook={(slotId) =>
                startLoading(async () => {
                  const result = await bookSlot({ matchId, clinicianId, slotId });
                  // Only returns on failure; success redirects to the booking page.
                  if (result?.error) {
                    setError(result.error);
                    const fresh = await loadClinician(clinicianId);
                    if (!("error" in fresh)) setProfile(fresh);
                  }
                })
              }
              booking={loading}
            />
          )}
        </div>
      )}
    </div>
  );
}

function SlotPicker({
  profile,
  firstName,
  timeZone,
  onBook,
  booking,
}: {
  profile: Profile;
  firstName: string;
  timeZone: string;
  onBook: (slotId: string) => void;
  booking: boolean;
}) {
  const days = new Map<string, { id: string; start: string }[]>();
  for (const slot of profile.slots) {
    const day = formatDay(slot.start, timeZone);
    days.set(day, [...(days.get(day) ?? []), slot]);
  }
  const dayList = [...days.entries()].slice(0, 7);
  const [dayIndex, setDayIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const chosen = profile.slots.find((s) => s.id === selected);
  const slots = dayList[dayIndex]?.[1] ?? [];

  return (
    <div>
      <p className="text-[0.95rem] leading-relaxed text-teal-900/85">{profile.bio}</p>
      <p className="mt-1 text-sm text-muted">{profile.years_experience} years in practice</p>

      {dayList.length === 0 ? (
        <p className="mt-4 text-sm text-teal-900">
          No openings in the next two weeks. A Care Navigator can add you to {firstName}&rsquo;s
          waitlist.
        </p>
      ) : (
        <>
          <p className="mt-5 text-sm font-semibold text-teal-900">
            Pick a time <span className="font-normal text-muted">({zoneLabel(timeZone)})</span>
          </p>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Days">
            {dayList.map(([day], index) => (
              <button
                key={day}
                type="button"
                role="tab"
                aria-selected={index === dayIndex}
                onClick={() => {
                  setDayIndex(index);
                  setSelected(null);
                }}
                className={cn(
                  "shrink-0 rounded-xl border px-3 py-2 text-left text-sm transition",
                  index === dayIndex
                    ? "border-teal-700 bg-teal-50 font-semibold text-teal-900"
                    : "border-teal-800/15 bg-paper text-teal-900 hover:border-teal-700/50",
                )}
              >
                {day.split(",")[0]}
                <span className="block text-xs font-normal text-muted">{day.split(", ")[1]}</span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2" role="tabpanel">
            {slots.map((slot) => (
              <button
                key={slot.id}
                type="button"
                onClick={() => setSelected(slot.id)}
                aria-pressed={selected === slot.id}
                className={cn(
                  "rounded-full border px-4 py-2 text-sm font-medium transition",
                  selected === slot.id
                    ? "border-teal-700 bg-teal-700 text-paper"
                    : "border-teal-800/20 bg-paper text-teal-900 hover:border-teal-700",
                )}
              >
                {formatTime(slot.start, timeZone)}
              </button>
            ))}
          </div>
          {chosen && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-paper p-3 ring-1 ring-teal-800/10">
              <p className="text-sm text-teal-900">
                <span className="font-semibold">{formatDateTime(chosen.start, timeZone)}</span> with{" "}
                {firstName}
                <span className="block text-xs text-muted">Video visit · 60 minutes</span>
              </p>
              <button
                type="button"
                className={buttonClasses("primary")}
                disabled={booking}
                onClick={() => onBook(chosen.id)}
              >
                {booking ? <Spinner /> : null} Confirm booking
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
