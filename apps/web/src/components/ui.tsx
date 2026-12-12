/** Small, shared building blocks. Plain Tailwind; no component library. */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

type ButtonVariant = "primary" | "secondary" | "ghost";

export function buttonClasses(variant: ButtonVariant = "primary", size: "md" | "lg" = "md") {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition",
    "disabled:cursor-not-allowed disabled:opacity-50",
    size === "lg" ? "px-7 py-3.5 text-base" : "px-5 py-2.5 text-sm",
    variant === "primary" &&
      "bg-amber-400 text-teal-900 shadow-[0_1px_0_rgb(0_0_0/0.08)] hover:bg-amber-300 active:translate-y-px",
    variant === "secondary" &&
      "border border-teal-800/25 bg-paper text-teal-800 hover:border-teal-800/50 hover:bg-teal-50",
    variant === "ghost" && "text-teal-800 hover:bg-teal-50",
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: "md" | "lg" }) {
  return (
    <button type="button" className={cn(buttonClasses(variant, size), className)} {...props} />
  );
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "rounded-(--radius-card) border border-teal-800/8 bg-paper shadow-(--shadow-card)",
        className,
      )}
      {...props}
    />
  );
}

export function Chip({
  children,
  tone = "teal",
}: {
  children: ReactNode;
  tone?: "teal" | "amber" | "plain";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[0.8rem] font-medium",
        tone === "teal" && "bg-teal-50 text-teal-800",
        tone === "amber" && "bg-amber-50 text-teal-900 ring-1 ring-amber-400/40",
        tone === "plain" && "bg-cream-deep text-teal-900",
      )}
    >
      {children}
    </span>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
  icon,
}: {
  tone?: "info" | "care" | "warm";
  title?: ReactNode;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex gap-3 rounded-2xl px-4 py-3.5 text-[0.95rem] leading-relaxed",
        tone === "info" && "bg-teal-50 text-teal-900",
        tone === "warm" && "bg-amber-50 text-teal-900 ring-1 ring-amber-400/30",
        tone === "care" && "bg-paper text-teal-900 ring-1 ring-teal-800/15",
      )}
    >
      {icon && <div className="mt-0.5 shrink-0 text-teal-700">{icon}</div>}
      <div>
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? "mt-0.5" : undefined}>{children}</div>
      </div>
    </div>
  );
}

/** A calm, always-visible way to get help right now. */
export function CrisisNotice({ compact = false }: { compact?: boolean }) {
  return (
    <Notice tone="care" icon={<HeartIcon />} title="If you need support right now">
      {compact ? (
        <>
          Call or text{" "}
          <a className="font-semibold underline underline-offset-2" href="tel:988">
            988
          </a>{" "}
          any time. In an emergency, call 911.
        </>
      ) : (
        <>
          You can call or text{" "}
          <a className="font-semibold underline underline-offset-2" href="tel:988">
            988
          </a>{" "}
          (Suicide &amp; Crisis Lifeline) any time, day or night. In an emergency, call 911. A
          LunaJoy Care Navigator can also help you get seen sooner.
        </>
      )}
    </Notice>
  );
}

const AVATAR_TONES = [
  "bg-teal-100 text-teal-900",
  "bg-amber-100 text-teal-900",
  "bg-sage-200 text-teal-900",
  "bg-cream-deep text-teal-900",
];

export function Avatar({
  name,
  id,
  size = "md",
}: {
  name: string;
  id: string;
  size?: "md" | "lg";
}) {
  const initials = name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("");
  const tone = AVATAR_TONES[Number(id.replace(/\D/g, "")) % AVATAR_TONES.length];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-display",
        size === "lg" ? "size-16 text-2xl" : "size-12 text-lg",
        tone,
      )}
    >
      {initials}
    </span>
  );
}

/** Match score as a ring. The number is the patient-facing fit, 0–100. */
export function ScoreRing({ score }: { score: number }) {
  const r = 23;
  const circumference = 2 * Math.PI * r;
  return (
    <div
      className="relative size-16 shrink-0"
      role="img"
      aria-label={`Match score ${score} out of 100`}
    >
      <svg viewBox="0 0 52 52" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="26" cy="26" r={r} fill="none" stroke="var(--color-teal-50)" strokeWidth="4" />
        <circle
          cx="26"
          cy="26"
          r={r}
          fill="none"
          stroke={score >= 80 ? "var(--color-teal-700)" : "var(--color-amber-400)"}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * circumference} ${circumference}`}
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 leading-none">
        <span className="text-[0.95rem] font-bold tabular-nums text-teal-900">{score}</span>
        <span className="text-[0.5rem] font-semibold uppercase tracking-[0.08em] text-muted">
          match
        </span>
      </span>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent",
        className,
      )}
    />
  );
}

// ── Icons (inline, decorative) ──────────────────────────────────────────────

const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className: "size-5",
};

export const HeartIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
  </svg>
);
export const CheckIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
export const CrossIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <path d="m7 7 10 10M17 7 7 17" />
  </svg>
);
export const InfoIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </svg>
);
export const ClockIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);
export const ArrowLeftIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <path d="M19 12H5m6-6-6 6 6 6" />
  </svg>
);
export const ArrowRightIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <path d="M5 12h14m-6-6 6 6-6 6" />
  </svg>
);
export const SparkIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />
  </svg>
);
export const DiffIcon = () => (
  <svg {...iconProps} aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M8 12h8" />
  </svg>
);
