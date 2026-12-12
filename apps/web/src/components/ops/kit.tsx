/** Building blocks for the console: calmer and denser than the patient app. */
import { type ReactNode, useId } from "react";
import { InfoIcon } from "@/components/ui";
import { cn } from "@/lib/cn";

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-3xl text-teal-800">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[0.95rem] text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Panel({
  title,
  description,
  action,
  children,
  className,
  flush = false,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** No inner padding (tables). */
  flush?: boolean;
}) {
  return (
    <section className={cn("rounded-2xl border border-teal-800/10 bg-paper", className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 border-b border-teal-800/8 px-5 py-3.5">
          <div>
            {title && <h2 className="font-semibold text-teal-900">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={flush ? undefined : "p-5"}>{children}</div>
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  info,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  /** What the number means and how it's counted, shown in a tooltip next to the label. */
  info?: string;
  tone?: "default" | "alert";
}) {
  const tipId = useId();
  return (
    <div
      className={cn(
        "relative rounded-2xl border bg-paper px-4 py-3.5",
        tone === "alert" ? "border-clay-700/30 bg-clay-50" : "border-teal-800/10",
      )}
    >
      <div className="flex items-center gap-1">
        <p className="text-xs font-medium text-muted">{label}</p>
        {info && (
          // Opens on hover and on keyboard focus (or a tap on touch screens). It spans the
          // card's width below it, so it never runs off the edge of the screen.
          <div className="group/tip">
            <button
              type="button"
              aria-label={`About ${label}`}
              aria-describedby={tipId}
              className="-m-1 flex rounded-full p-1 text-teal-700/60 transition-colors hover:text-teal-700 focus-visible:text-teal-700 focus-visible:outline-2 focus-visible:outline-teal-600 [&_svg]:size-3.5"
            >
              <InfoIcon />
            </button>
            <p
              id={tipId}
              role="tooltip"
              className="pointer-events-none invisible absolute inset-x-0 top-full z-20 mt-2 rounded-xl bg-teal-900 px-3.5 py-2.5 text-xs leading-relaxed text-paper opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100"
            >
              {info}
            </p>
          </div>
        )}
      </div>
      <p className="mt-1 font-display text-3xl tabular-nums text-teal-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

const BADGE_TONES = {
  teal: "bg-teal-50 text-teal-800",
  amber: "bg-amber-100 text-teal-900",
  clay: "bg-clay-50 text-clay-700",
  muted: "bg-cream-deep text-muted",
  solid: "bg-teal-800 text-paper",
} as const;

export function Badge({
  children,
  tone = "teal",
}: {
  children: ReactNode;
  tone?: keyof typeof BADGE_TONES;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold",
        BADGE_TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

/** A 0–1 meter, e.g. utilization. Turns amber past 80% and clay past 100%. */
export function Meter({ value, label }: { value: number; label: string }) {
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-2 w-28 overflow-hidden rounded-full bg-teal-800/8" aria-hidden="true">
        <div
          className={cn(
            "h-full rounded-full",
            value >= 1 ? "bg-clay-700" : value >= 0.8 ? "bg-amber-400" : "bg-teal-600",
          )}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
      <span className="w-10 text-right text-sm tabular-nums text-teal-900">
        <span className="sr-only">{label}: </span>
        {pct}%
      </span>
    </div>
  );
}

export const table = {
  wrap: "overflow-x-auto",
  table: "w-full text-left text-sm",
  head: "border-b border-teal-800/10 text-xs font-semibold uppercase tracking-wide text-muted",
  th: "px-4 py-2.5 font-semibold",
  row: "border-b border-teal-800/6 last:border-0",
  td: "px-4 py-3 align-top text-teal-900",
};

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-10 text-center text-sm text-muted">{children}</p>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-teal-800/6", className)} />;
}
