"use client";
/**
 * The availability simulator, live: events arrive over server-sent events and appear at the
 * top. This is what makes "available within 72 hours" in the match results real.
 */
import { useEffect, useState, useTransition } from "react";
import { setFeed } from "@/app/ops/actions";
import { Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import { opsStamp } from "@/lib/format";
import type { FeedEvent, FeedStatus } from "@/lib/ops";

const TYPE_LABEL: Record<FeedEvent["type"], { label: string; tone: string }> = {
  slot_booked: { label: "Booked", tone: "bg-cream-deep text-muted" },
  slot_reopened: { label: "Reopened", tone: "bg-teal-50 text-teal-800" },
  same_day_opening: { label: "Same-day", tone: "bg-amber-100 text-teal-900" },
};

export function LiveFeed({ initial }: { initial: FeedStatus }) {
  // The API sends events newest first.
  const [events, setEvents] = useState(initial.recent.slice(0, 12));
  const [running, setRunning] = useState(initial.running);
  const [connected, setConnected] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    const source = new EventSource("/api/ops/feed");
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.addEventListener("availability", (message) => {
      const event = JSON.parse((message as MessageEvent<string>).data) as FeedEvent;
      setEvents((current) =>
        current.some((e) => e.id === event.id) ? current : [event, ...current].slice(0, 12),
      );
    });
    return () => source.close();
  }, []);

  const control = (action: "start" | "stop" | "tick") =>
    start(async () => {
      const result = await setFeed(action);
      if (result.ok) setRunning(result.data.running);
    });

  return (
    <section className="rounded-2xl border border-teal-800/10 bg-paper">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-800/8 px-5 py-3.5">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-teal-900">
            <span className="relative flex size-2.5" aria-hidden="true">
              {running && connected && (
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-teal-600 opacity-60" />
              )}
              <span
                className={cn(
                  "relative inline-flex size-2.5 rounded-full",
                  running && connected ? "bg-teal-600" : "bg-muted/50",
                )}
              />
            </span>
            Live availability
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {running
              ? `Simulated scheduling events every ${Math.round(initial.interval_ms / 1000)}s`
              : "Simulator paused"}
            {!connected && " · reconnecting…"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {pending && <Spinner className="text-teal-700" />}
          <button
            type="button"
            onClick={() => control("tick")}
            disabled={pending}
            className="rounded-full border border-teal-800/20 px-3 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50"
          >
            Next event
          </button>
          <button
            type="button"
            onClick={() => control(running ? "stop" : "start")}
            disabled={pending}
            className="rounded-full bg-teal-800 px-3 py-1 text-xs font-semibold text-paper hover:bg-teal-700"
          >
            {running ? "Pause" : "Resume"}
          </button>
        </div>
      </div>
      <ol aria-live="polite" className="max-h-[23rem] divide-y divide-teal-800/6 overflow-y-auto">
        {events.length === 0 && (
          <li className="px-5 py-10 text-center text-sm text-muted">No events yet.</li>
        )}
        {events.map((event) => (
          <li key={event.id} className="flex items-start gap-3 px-5 py-2.5 animate-rise">
            <span
              className={cn(
                "mt-0.5 w-20 shrink-0 rounded-full px-2 py-0.5 text-center text-xs font-semibold",
                TYPE_LABEL[event.type].tone,
              )}
            >
              {TYPE_LABEL[event.type].label}
            </span>
            <span className="flex-1 text-sm text-teal-900">{event.message}</span>
            <time className="shrink-0 text-xs tabular-nums text-muted" dateTime={event.at}>
              {opsStamp(event.at).replace(/^\w+ \d+, /, "")}
            </time>
          </li>
        ))}
      </ol>
    </section>
  );
}
