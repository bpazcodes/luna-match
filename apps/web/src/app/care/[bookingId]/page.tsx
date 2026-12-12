import { switchMessage } from "@luna/engine/switching";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Avatar, Card, CheckIcon, CrisisNotice, Notice } from "@/components/ui";
import { ApiError, type BookingDetail, careApi, matchApi } from "@/lib/api";
import { formatDateTime, timezoneOf, zoneLabel } from "@/lib/format";
import { CareButton } from "./care-button";
import { FeedbackForm } from "./feedback-form";

export const metadata: Metadata = { title: "Your care" };

export default function CarePage(props: PageProps<"/care/[bookingId]">) {
  return (
    <div className="mx-auto max-w-2xl px-5 pb-12 sm:px-8">
      <Suspense
        fallback={<div className="h-72 animate-pulse rounded-(--radius-card) bg-paper/80" />}
      >
        <Care params={props.params} />
      </Suspense>
    </div>
  );
}

async function Care({ params }: { params: PageProps<"/care/[bookingId]">["params"] }) {
  const { bookingId } = await params;
  let detail: BookingDetail;
  try {
    detail = await careApi.get(bookingId);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { booking, clinician, switch_state: state } = detail;
  const match = await matchApi.get(booking.match_id);
  const timeZone = timezoneOf(match.intake.state);
  const first = clinician.full_name.split(" ")[0] ?? clinician.full_name;
  const decision = state.latest_decision;

  return (
    <div className="animate-rise space-y-5 pt-2">
      <Card className="p-6 sm:p-8">
        <div className="flex items-center gap-4">
          <Avatar name={clinician.full_name} id={clinician.id} size="lg" />
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.12em] text-teal-700">
              {booking.status === "confirmed"
                ? "You're booked"
                : booking.status === "switched"
                  ? "Previous clinician"
                  : "Session complete"}
            </p>
            <h1 className="mt-1 font-display text-3xl leading-tight text-teal-800">
              {clinician.full_name}, {clinician.credentials}
            </h1>
            <p className="text-sm text-muted">{clinician.pronouns}</p>
          </div>
        </div>
        <div className="mt-6 flex items-start gap-3 rounded-2xl bg-teal-50 p-4">
          <span className="mt-0.5 text-teal-700">
            <CheckIcon />
          </span>
          <div>
            <p className="font-semibold text-teal-900">
              {formatDateTime(booking.start, timeZone)}{" "}
              <span className="font-normal text-muted">{zoneLabel(timeZone)}</span>
            </p>
            <p className="text-sm text-teal-900/75">
              Video visit · 60 minutes · Booking {booking.id}
            </p>
          </div>
        </div>
        {booking.status === "switched" && (
          <p className="mt-4 text-sm text-muted">
            You&rsquo;ve since moved to a new clinician. This page is kept for your records.
          </p>
        )}
      </Card>

      {booking.status === "confirmed" && (
        <Card className="border-dashed p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
            Demo control
          </p>
          <p className="mt-2 text-[0.95rem] text-teal-900/85">
            In real life LunaHub knows when a session has happened. Here you can move the story
            forward.
          </p>
          <div className="mt-4">
            <CareButton action="complete" bookingId={booking.id} variant="secondary">
              Mark the session as completed
            </CareButton>
          </div>
        </Card>
      )}

      {state.feedback_due && (
        <Card className="p-6 sm:p-8">
          <h2 className="font-display text-2xl text-teal-800">
            How did your session with {first} go?
          </h2>
          <p className="mt-2 text-[0.95rem] text-muted">
            Two quick questions. Your answers help us make sure {first} is the right fit, and only
            our care team sees them.
          </p>
          <FeedbackForm bookingId={booking.id} firstName={first} />
        </Card>
      )}

      {!state.feedback_due && decision && booking.status !== "switched" && (
        <Card className="p-6 sm:p-8">
          {decision === "urgent_rematch" && (
            <div className="mb-5">
              <CrisisNotice />
            </div>
          )}
          <h2 className="font-display text-2xl text-teal-800">
            {decision === "continue" && "Great to hear"}
            {decision === "encourage_second_session" && "Thanks for being honest"}
            {decision === "rematch_unlocked" && "Let's find a better fit"}
            {decision === "urgent_rematch" && "We're here for you"}
          </h2>
          <p className="mt-2 leading-relaxed text-teal-900/85">{switchMessage(decision, first)}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            {(decision === "continue" || decision === "encourage_second_session") && (
              <CareButton action="next" bookingId={booking.id}>
                {decision === "continue"
                  ? `Book your next session with ${first}`
                  : `Book a second session with ${first}`}
              </CareButton>
            )}
            {state.can_rematch && (
              <CareButton action="rematch" bookingId={booking.id}>
                See new matches
              </CareButton>
            )}
          </div>
          {decision === "encourage_second_session" && (
            <p className="mt-4 text-sm text-muted">
              Still not right after your next session? You&rsquo;ll be able to see new matches
              straight away.
            </p>
          )}
          {state.sessions_with_feedback > 0 && (
            <p className="mt-6 border-t border-teal-800/10 pt-4 text-xs text-muted">
              Sessions with {first} so far: {state.sessions_with_feedback}
            </p>
          )}
        </Card>
      )}

      <Notice tone="info">
        Need help with anything? A LunaJoy Care Navigator can answer questions about billing,
        scheduling or finding the right clinician.{" "}
        <Link href="/" className="font-semibold underline underline-offset-2">
          Start over
        </Link>
      </Notice>
    </div>
  );
}
