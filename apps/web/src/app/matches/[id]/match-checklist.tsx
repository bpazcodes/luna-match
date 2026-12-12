/** ✓/✗ list of everything the patient asked for, shown under "Why this match?". */
import { CheckIcon, CrossIcon } from "@/components/ui";
import type { BreakdownItem } from "@/lib/breakdown";
import { cn } from "@/lib/cn";

export function MatchChecklist({
  items,
  firstName,
}: {
  items: BreakdownItem[];
  firstName: string;
}) {
  return (
    <div className="mt-4 border-t border-teal-800/10 pt-4">
      <p className="text-sm font-semibold text-teal-900">
        How {firstName} matches what you asked for
      </p>
      <ul className="mt-2.5 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {items.map((item) => (
          <li
            key={item.key}
            className={cn(
              "flex items-start gap-2 text-sm leading-snug",
              item.met ? "text-teal-900" : "text-clay-700",
            )}
          >
            <span className={cn("mt-px shrink-0", item.met ? "text-teal-700" : "text-clay-700")}>
              {item.met ? <CheckIcon /> : <CrossIcon />}
            </span>
            <span>
              <span className="sr-only">{item.met ? "Matches: " : "Doesn't match: "}</span>
              {item.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
