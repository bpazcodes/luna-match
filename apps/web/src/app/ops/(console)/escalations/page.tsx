import type { Escalation } from "@luna/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { ActionButton } from "@/components/ops/action-button";
import { Badge, Empty, PageHeader, Panel, Skeleton } from "@/components/ops/kit";
import { opsStamp } from "@/lib/format";
import { opsApi } from "@/lib/ops";
import { resolveEscalation } from "../../actions";

export const metadata: Metadata = { title: "Inbox" };

const TYPE_LABEL: Record<Escalation["type"], string> = {
  safety_concern: "Safety concern",
  urgent_intake: "Urgent intake",
  rematch_requested: "Re-match requested",
  supply_gap: "Supply gap",
};

export default function EscalationsPage() {
  return (
    <>
      <PageHeader
        title="Care Navigation inbox"
        description="Raised automatically by the engine and the switching rules. Alerts carry a random patient reference and reasons, never identity or free-text comments."
      />
      <Suspense fallback={<Skeleton className="h-80" />}>
        <Inbox />
      </Suspense>
    </>
  );
}

async function Inbox() {
  const { escalations } = await opsApi.escalations();
  const open = escalations
    .filter((e) => e.status === "open")
    .sort((a, b) => (a.priority === b.priority ? 0 : a.priority === "urgent" ? -1 : 1));
  const resolved = escalations.filter((e) => e.status === "resolved");

  return (
    <div className="space-y-6">
      <Panel title={`Open · ${open.length}`} flush>
        {open.length === 0 ? (
          <Empty>Nothing waiting. New alerts appear here as they happen.</Empty>
        ) : (
          <ul className="divide-y divide-teal-800/6">
            {open.map((e) => (
              <EscalationRow key={e.id} escalation={e} />
            ))}
          </ul>
        )}
      </Panel>
      {resolved.length > 0 && (
        <Panel title={`Resolved · ${resolved.length}`} flush>
          <ul className="divide-y divide-teal-800/6 opacity-75">
            {resolved.map((e) => (
              <EscalationRow key={e.id} escalation={e} />
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

function EscalationRow({ escalation: e }: { escalation: Escalation }) {
  return (
    <li className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
      <div className="flex shrink-0 gap-1.5 sm:w-44 sm:flex-col sm:items-start">
        <Badge tone={e.priority === "urgent" ? "clay" : "amber"}>
          {e.priority === "urgent" ? "Urgent" : "Normal"}
        </Badge>
        <span className="text-xs font-semibold text-teal-900">{TYPE_LABEL[e.type]}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed text-teal-900">
          <LinkedSummary text={e.summary} />
        </p>
        <p className="mt-1 text-xs text-muted">
          {opsStamp(e.created_at)} · Patient ref {e.patient_ref} ·{" "}
          {e.target === "webhook" ? "Sent to webhook" : "Mock inbox"}
          {e.delivery_status === "failed" && (
            <span className="font-semibold text-clay-700"> · delivery failed</span>
          )}
        </p>
      </div>
      {e.status === "open" ? (
        <ActionButton action={resolveEscalation.bind(null, e.id)}>Mark resolved</ActionButton>
      ) : (
        <Badge tone="muted">Resolved</Badge>
      )}
    </li>
  );
}

/** Turns match ids in a summary into links to the audit record. */
function LinkedSummary({ text }: { text: string }) {
  return text.split(/(mt_[a-z0-9]+)/).map((part, i) =>
    /^mt_[a-z0-9]+$/.test(part) ? (
      <Link
        // biome-ignore lint/suspicious/noArrayIndexKey: stable split of a fixed string
        key={i}
        href={`/ops/audit/${part}`}
        className="font-mono text-[0.85em] text-teal-700 underline underline-offset-2"
      >
        {part}
      </Link>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: stable split of a fixed string
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}
