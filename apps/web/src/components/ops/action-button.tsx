"use client";
/** A button that runs a bound server action, shows progress, and reports errors inline. */
import { type ReactNode, useState, useTransition } from "react";
import { Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";

type Outcome = { ok: true } | { ok: false; error: string };

export function ActionButton({
  action,
  children,
  confirm,
  tone = "secondary",
  size = "sm",
  className,
}: {
  action: () => Promise<Outcome>;
  children: ReactNode;
  /** Ask before running (for destructive actions). */
  confirm?: string;
  tone?: "primary" | "secondary" | "danger" | "link";
  size?: "sm" | "md";
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className={cn("inline-flex flex-col items-start gap-1", className)}>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setError(null);
          start(async () => {
            const result = await action();
            if (!result.ok) setError(result.error);
          });
        }}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full font-semibold transition disabled:opacity-50",
          size === "sm" ? "px-3 py-1 text-xs" : "px-4 py-2 text-sm",
          tone === "primary" && "bg-amber-400 text-teal-900 hover:bg-amber-300",
          tone === "secondary" &&
            "border border-teal-800/20 bg-paper text-teal-800 hover:border-teal-800/40 hover:bg-teal-50",
          tone === "danger" && "border border-clay-700/30 bg-paper text-clay-700 hover:bg-clay-50",
          tone === "link" && "px-0 py-0 text-teal-700 underline-offset-2 hover:underline",
        )}
      >
        {pending && <Spinner />}
        {children}
      </button>
      {error && (
        <span role="alert" className="text-xs text-clay-700">
          {error}
        </span>
      )}
    </span>
  );
}
