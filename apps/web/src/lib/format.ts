/** Date formatting in the patient's state time zone (their clinicians' times are shown in it). */
import { STATES, type StateCode } from "@luna/shared";

export function timezoneOf(state: StateCode): string {
  return STATES.find((s) => s.id === state)?.timezone ?? "America/New_York";
}

export function formatDay(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone,
  }).format(new Date(iso));
}

export function formatTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(
    new Date(iso),
  );
}

export function formatDateTime(iso: string, timeZone: string) {
  return `${formatDay(iso, timeZone)} at ${formatTime(iso, timeZone)}`;
}

/** Short zone label, e.g. "CT". */
export function zoneLabel(timeZone: string) {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
    .formatToParts(new Date())
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? "";
}

/** Ops console timestamps, always in Eastern time so the whole team reads the same clock. */
export function opsStamp(iso: string) {
  return `${new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  }).format(new Date(iso))} ET`;
}

export function percent(value: number | null) {
  return value === null ? "–" : `${value}%`;
}

export function opsDate(iso: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "America/New_York",
  }).format(new Date(iso));
}
